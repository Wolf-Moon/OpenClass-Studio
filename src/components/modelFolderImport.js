// Runs only inside the model authoring frame. The player owns parsing and saving.
(() => {
  const input = document.getElementById('file');
  if (!input?.accept.split(',').includes('.fbx') || typeof input.onchange !== 'function') return;
  const folder = document.createElement('input');
  folder.type = 'file';
  if (!('webkitdirectory' in folder)) return;
  folder.webkitdirectory = true;
  folder.multiple = true;
  const label = document.createElement('label');
  label.append('选择模型文件夹（含贴图）', folder);
  const fileLabel = input.closest('label');
  fileLabel.after(label);
  const help = label.nextElementSibling;
  if (help?.tagName === 'SMALL') {
    help.textContent = 'FBX 有单独贴图时，选择包含模型和贴图的文件夹；已提示缺图的模型也可以这样补齐。也可在“导入模型”中同时选中模型和贴图。';
  }
  folder.onchange = async () => {
    const files = Array.from(folder.files);
    folder.value = '';
    if (!files.length || input.disabled) return;
    const models = files.filter(file => /\.(fbx|glb|gltf|obj)$/i.test(file.name));
    const status = document.getElementById('status');
    if (models.length !== 1) {
      status.hidden = false;
      status.textContent = models.length
        ? '文件夹中有多个模型。请在“导入模型”中一起选中要用的模型和贴图。'
        : '文件夹中没有找到 FBX、GLB、glTF 或 OBJ 模型。';
      return;
    }
    const model = models[0];
    const selection = new DataTransfer();
    selection.items.add(model);
    if (/\.fbx$/i.test(model.name)) {
      for (const file of files) {
        if (/\.(png|jpe?g|webp|bmp|tga)$/i.test(file.name)) selection.items.add(file);
      }
    }
    input.files = selection.files;
    folder.disabled = true;
    try {
      await input.onchange(new Event('change'));
    } finally {
      folder.disabled = false;
    }
  };
})();
