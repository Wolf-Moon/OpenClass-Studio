const fs = require('node:fs/promises');
const {parseEnv} = require('node:util');
const {capabilities} = require('./student-ai-tasks.cjs');

async function readServerModelPresets(file) {
  let values = {};
  let found = false;
  try {
    const bytes = await fs.readFile(file);
    const bom = bytes.subarray(0,2).toString('hex');
    const encoding = bom === 'fffe' ? 'utf-16le' : bom === 'feff' ? 'utf-16be' : 'utf-8';
    const source = new TextDecoder(encoding, {fatal:true}).decode(bytes);
    if (source.includes('\0')) throw Error('配置文件编码无效');
    values = parseEnv(source);
    found = true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw Error('无法读取服务器的 .env 文件，请另存为 UTF-8 并检查路径：'+file);
  }
  const fields = {OPENCLASS_AI_PROVIDER:'provider', OPENCLASS_AI_ENDPOINT:'endpoint',
    OPENCLASS_AI_MODEL:'model', OPENCLASS_AI_API_KEY:'key', OPENCLASS_AI_IMAGE_MODEL:'imageModel',
    OPENCLASS_AI_SYSTEM_PROMPT:'systemPrompt'};
  const preset = {}, studentBindings = {};
  const grantKey = 'OPENCLASS_STUDENT_DEFAULT_ALLOWED';
  for (const [name,value] of Object.entries(values)) {
    if (name === grantKey) continue;
    if (/^OPENCLASS_STUDENT_(TEXT|VISION|OCR|ASR|TTS)_(ENDPOINT|MODEL|API_KEY|VOICE)$/.test(name)) {
      studentBindings[name] = value;
    } else if (Object.hasOwn(fields,name)) {
      if (value) preset[fields[name]] = value;
    } else if (/^OPENCLASS_(AI|STUDENT)_/.test(name)) {
      throw Error('.env 含有无法识别的模型或学生配置项，请对照模板检查拼写');
    }
  }
  const allowed = (values[grantKey] ?? process.env[grantKey] ?? '').trim().toLowerCase().split(/[,，\s]+/).filter(Boolean);
  if (allowed.some(cap => !capabilities.includes(cap)))
    throw Error(grantKey + ' 只接受 text、vision、ocr、asr、tts，留空表示默认全部关闭');
  return {preset,studentBindings,presetInfo:{path:file,found},defaultStudentCapabilities:[...new Set(allowed)]};
}
module.exports = {readServerModelPresets};
