// Classroom-owned group replacement; clients cannot supply another student's identity.
function createPhotoWalls(transfers, roster) {
  const walls = new Map();
  const fail = (status, message) => {
    throw Object.assign(Error(message), { status });
  };
  const id = (value) => {
    if (typeof value !== 'string' || !/^[\w.-]{1,80}$/.test(value)) fail(400, '照片墙编号无效');
    return value;
  };
  const describe = (w) => ({
    id: w.id,
    title: w.title,
    groups: w.groups,
    multiple: w.multiple,
    mediaMode: w.mediaMode,
    submissionMode: w.submissionMode,
    minPhotos: w.minPhotos,
    maxPhotos: w.maxPhotos,
  });
  return {
    clear() {
      walls.clear();
    },
    describe() {
      return [...walls.values()].map(describe);
    },
    invoke(actor, operation, p = {}) {
      if (!p || typeof p !== 'object') fail(400, '照片墙参数无效');
      if (operation === 'photoWall.configure') {
        if (actor !== 'teacher') fail(403, '只有教师能配置照片墙');
        const key = id(p.id);
        if (!Number.isInteger(p.groups) || p.groups < 1 || p.groups > 200)
          fail(400, '小组数量须为1到200');
        if (typeof p.title !== 'string' || !p.title.trim() || p.title.length > 120)
          fail(400, '照片墙标题无效');
        if (!walls.has(key) && walls.size >= 20) fail(409, '本次课堂最多20面照片墙');
        const w = walls.get(key) || { id: key, photos: new Map() };
        const multiple = p.multiple === true;
        const minPhotos = multiple ? (p.minPhotos ?? 1) : 1;
        const maxPhotos = multiple ? (p.maxPhotos ?? 10) : 1;
        if (
          !Number.isInteger(minPhotos) ||
          !Number.isInteger(maxPhotos) ||
          minPhotos < 1 ||
          maxPhotos > 50 ||
          minPhotos > maxPhotos
        )
          fail(400, '每组照片张数须满足1 ≤ 最少张数 ≤ 最多张数 ≤ 50');
        const mediaMode = p.mediaMode ?? 'photo';
        if (!['photo', 'video', 'mixed'].includes(mediaMode)) fail(400, '作品类型无效');
        Object.assign(w, { multiple, minPhotos, maxPhotos, mediaMode });
        const submissionMode = p.submissionMode || 'group';
        if (!['person', 'group'].includes(submissionMode)) fail(400, '提交身份无效');
        w.submissionMode = submissionMode;
        w.title = p.title;
        w.groups = p.groups;
        walls.set(key, w);
        return describe(w);
      }
      const w = walls.get(id(p.id));
      if (!w) fail(404, '照片墙尚未开启，请等待教师连接');
      if (operation === 'photoWall.list') {
        if (actor !== 'teacher') fail(403, '学生不能读取其他小组作品');
        // Files may have been removed through the generic transport API.
        for (const [group, item] of w.photos) {
          item.files = item.files.filter((f) => {
            try {
              transfers.invoke('teacher', 'file.status', { id: f.fileId });
              return true;
            } catch {
              return false;
            }
          });
          if (!item.files.length) w.photos.delete(group);
          else {
            item.fileId = item.files[0].fileId;
            item.name = item.files[0].name;
          }
        }
        return {
          ...describe(w),
          photos: [...w.photos.values()]
            .filter((x) => roster || x.group <= w.groups)
            .map((x) => ({
              ...x,
              displayName:
                roster && w.submissionMode === 'group'
                  ? roster.nameForNumber(x.group) || x.displayName
                  : x.displayName,
            }))
            .sort((a, b) => a.group - b.group),
        };
      }
      if (operation !== 'photoWall.submit') fail(400, '未知照片墙操作');
      if (actor === 'teacher') fail(403, '请通过学生端提交小组作品');
      const identity = roster?.select(actor, w.submissionMode);
      if (identity && p.group !== undefined && p.group !== identity.group)
        fail(403, '只能向教师分配的身份提交');
      if (identity) p = { ...p, group: identity.group };
      if (!Number.isInteger(p.group) || p.group < 1 || (!roster && p.group > w.groups))
        fail(400, '小组编号超出范围');
      const ids = p.fileIds ?? [p.fileId];
      if (
        !Array.isArray(ids) ||
        ids.length < w.minPhotos ||
        ids.length > w.maxPhotos ||
        new Set(ids).size !== ids.length ||
        ids.some((x) => typeof x !== 'string')
      )
        fail(400, '每组须提交 ' + w.minPhotos + ' 至 ' + w.maxPhotos + ' 张不同照片');
      const validateFile = (fileId, imageOnly = false) => {
        const f = transfers.invoke(actor, 'file.status', { id: fileId });
        if (
          f.owner !== actor ||
          !f.complete ||
          f.kind !== 'file' ||
          f.channel !== 'photo-wall.' + w.id
        )
          fail(400, '请先完成本作品墙的文件上传');
        const video = ['video/mp4', 'video/webm', 'video/quicktime'].includes(f.mime);
        const image = ['image/jpeg', 'image/png', 'image/webp'].includes(f.mime);
        if (
          (!video && !image) ||
          (imageOnly && !image) ||
          f.size < 12 ||
          f.size > (video ? 1024 : 8) * 1024 * 1024
        )
          fail(400, '图片须为8MB以内JPEG/PNG/WEBP，视频须为1024MB以内MP4/WebM/MOV');
        const bytes = Buffer.from(
          transfers.invoke(actor, 'file.read', { id: f.id, offset: 0, length: 32 }).base64,
          'base64',
        );
        const valid =
          f.mime === 'image/jpeg'
            ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
            : f.mime === 'image/png'
              ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
              : f.mime === 'image/webp'
                ? bytes.toString('ascii', 0, 4) === 'RIFF' &&
                  bytes.toString('ascii', 8, 12) === 'WEBP'
                : f.mime === 'video/webm'
                  ? bytes.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]))
                  : bytes.toString('ascii', 4, 8) === 'ftyp';
        if (!valid) fail(400, '文件内容与格式不符');
        return { fileId: f.id, name: f.name, mime: f.mime, video };
      };
      if (p.details !== undefined && (!Array.isArray(p.details) || p.details.length > 50))
        fail(400, '作品信息无效');
      const files = ids.map((fileId) => {
        const file = validateFile(fileId);
        if ((w.mediaMode === 'photo' && file.video) || (w.mediaMode === 'video' && !file.video))
          fail(400, '当前作品墙不接受此文件类型');
        const detail = (p.details || []).find((d) => d && d.fileId === fileId) || {};
        if (detail.posterId) {
          validateFile(detail.posterId, true);
          file.posterId = detail.posterId;
        }
        for (const key of ['width', 'height'])
          if (Number.isInteger(detail[key]) && detail[key] > 0 && detail[key] <= 32768)
            file[key] = detail[key];
        return file;
      });
      const previous = w.photos.get(p.group);
      if (
        previous?.participantId === actor &&
        JSON.stringify(previous.files) === JSON.stringify(files)
      )
        return previous;
      const item = {
        group: p.group,
        ...identity,
        fileId: files[0].fileId,
        name: files[0].name,
        files,
        participantId: actor,
        updatedAt: Date.now(),
      };
      w.photos.set(p.group, item);
      const referenced = new Set(
        [...w.photos.values()].flatMap((row) =>
          row.files.flatMap((f) => [f.fileId, f.posterId].filter(Boolean)),
        ),
      );
      for (const oldId of (previous?.files || []).flatMap((f) =>
        [f.fileId, f.posterId].filter(Boolean),
      )) {
        if (!referenced.has(oldId))
          try {
            transfers.invoke('teacher', 'file.remove', { id: oldId });
          } catch {}
      }
      return item;
    },
  };
}
module.exports = { createPhotoWalls };
