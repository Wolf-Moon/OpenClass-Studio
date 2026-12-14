const fs = require('node:fs');
const path = require('node:path');

function pickElement({action, origin, sample}) {
  if (location.origin !== origin) throw Error('当前页面域名与流程设置不符');
  const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.disabled;
  const toggle=action==='勾选'||action==='取消勾选'||action==='选中单选项';
  const selector = toggle?(action==='选中单选项'?'input[type=radio],[role=radio]':'input[type=checkbox],[role=checkbox],[role=switch]'):action === '点击' ? 'button,a[href],[role=button],input[type=button],input[type=submit],input[type=checkbox],input[type=radio],[role=checkbox],[role=radio]' : action==='选择'?'select:not([multiple])':action==='填写'?"textarea,[contenteditable=true],[contenteditable=''],input:not([type]),input[type=text],input[type=search],input[type=email],input[type=tel],input[type=url],input[type=number],input[type=date],input[type=time],input[type=datetime-local],input[type=month],input[type=week]":'input';
  function names(el) {
    return [el.getAttribute('aria-label'),el.placeholder,...Array.from(el.labels || [], l=>l.textContent.trim()),
      action === '点击' ? el.innerText?.trim() : '',el.type === 'submit' ? el.value : ''];
  }
  return new Promise((resolve,reject)=>{
    const notice=document.createElement('div');
    notice.textContent='OpenClass · 请点选「'+action+'」的目标。Esc 取消';
    notice.style.cssText='position:fixed;bottom:12px;left:12px;padding:10px 16px;background:#153657;color:white;z-index:2147483647;pointer-events:none';
    document.documentElement.append(notice);
    const timeout=setTimeout(()=>finish(null,'点选超时，请重试'),90000);
    function finish(value,error){
      clearTimeout(timeout);notice.remove();window.removeEventListener('click',click,true);window.removeEventListener('keydown',key,true);
      if(error)reject(Error(error));else resolve(value);
    }
    function key(e){if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();finish(null,'已取消点选');}}
    function click(e){
      if(!e.isTrusted)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(action==='核对账号'){
        const text=e.target.textContent.trim();
        if(!sample||e.target.children.length||!text.includes(sample)||text.length>128){notice.textContent='请选择只含登录结果账号文字的元素，核对示例账号是否一致';return;}
        finish(text.split(sample).join('{账号}'));return;
      }
      const choices=Array.from(document.querySelectorAll(selector)).filter(el=>visible(el)&&(toggle||action==='点击'||action==='选择'||action==='填写'&&!el.readOnly||(!el.readOnly&&(action==='密码'?el.type==='password':['text','email','tel','number'].includes(el.type)))));
      const target=e.target.closest(selector)||e.target.closest('label')?.control;
      if(action==='点击'&&target?.matches('input[type=checkbox],input[type=radio],[role=checkbox],[role=radio],[role=switch]')){notice.textContent='请按 Esc 返回，用“选择”指定最终状态';return;}
      if(!choices.includes(target)){notice.textContent='请选择可见且可操作的'+(action==='点击'?'按钮或链接':'对应输入框');return;}
      const label=names(target).find(name=>name && name.length<=128 && !/[\r\n]/.test(name) && !name.startsWith('@控件') && choices.filter(el=>names(el).includes(name)).length===1);
      if(label){finish(label);return;}
      if(target.id && /^[\w.-]{1,95}$/.test(target.id) && choices.filter(el=>el.id===target.id).length===1){finish('@控件ID '+target.id);return;}
      finish('@控件序号 '+(choices.indexOf(target)+1)+'/'+choices.length);
    }
    window.addEventListener('click',click,true);window.addEventListener('keydown',key,true);
  });
}

function createRecorder() {
  let browser, page, origin, opening=false, picking=false;
  async function close(){const current=browser;browser=page=undefined;if(current)await current.close();}
  return {close,async open(url){
    if(opening)throw Error('录制窗口正在启动');
    const target=new URL(url);
    if(target.protocol!=='https:'||target.username||target.password)throw Error('请输入 HTTPS 登录页');
    opening=true;
    try{
      await close();
      const candidates=['Microsoft/Edge/Application/msedge.exe','Google/Chrome/Application/chrome.exe'].flatMap(name=>
        [process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).map(base=>path.join(base,name)));
      const executablePath=candidates.find(f=>fs.existsSync(f));if(!executablePath)throw Error('教师机需要安装 Edge 或 Chrome');
      browser=await require('playwright-core').chromium.launch({executablePath,headless:false});
      page=await browser.newPage();origin=target.origin;
      await page.goto(target.href,{waitUntil:'domcontentloaded',timeout:30000});return {ok:true};
    }catch(e){await close();throw e;}finally{opening=false;}
  },async pick({action,sample,activity}){
    if(!page||page.isClosed())throw Error('请先打开录制窗口');
    if(picking)throw Error('请先完成当前点选');
    if(!['账号','密码','填写','选择','勾选','取消勾选','选中单选项','点击','核对账号'].includes(action))throw Error('未知步骤');
    const current=new URL(page.url()).origin;
    if(current!==origin && !(action==='核对账号' && activity && new URL(activity).protocol==='https:' && new URL(activity).origin===current))throw Error('请填写实际登录域名；核对账号可在所填活动网址的域名上进行');
    picking=true;
    try{await page.bringToFront();
      const label=await page.evaluate(pickElement,{action,origin:current,sample:String(sample||'')});
      if(typeof label!=='string'||!label||label.length>128||/[\r\n]/.test(label))throw Error('所选控件无法保存');
      return {line:action+' '+label};
    }finally{picking=false;}
  }};
}
module.exports={createRecorder,pickElement};
