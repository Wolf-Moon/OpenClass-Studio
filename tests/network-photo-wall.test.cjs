const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createClassroomService } = require('../electron/classroom-service.cjs');
test('照片墙小组替换、身份隔离、格式校验、分墙及课堂清理', async (t) => {
  const service = createClassroomService();
  t.after(() => service.stop());
  const state = await service.control('start', { localOnly: true });
  const post = async (route, input, token) => {
    const res = await fetch(state.urls[0] + 'api/' + route, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: JSON.stringify(input),
    });
    return { status: res.status, data: await res.json() };
  };
  const a = (await post('join', { name: '甲', code: state.code })).data;
  const b = (await post('join', { name: '乙', code: state.code })).data;
  const teacher = (operation, payload) => service.control('transfer', { operation, payload });
  const student = (who, operation, payload) => post('transfer', { operation, payload }, who.token);
  await teacher('photoWall.configure', { id: 'wall', title: '绘画', groups: 8 });
  await teacher('photoWall.configure', { id: 'other', title: '另一任务', groups: 8 });
  assert.equal(
    (await student(a, 'photoWall.configure', { id: 'wall', title: '恶意更改', groups: 1 })).status,
    403,
  );
  assert.equal((await student(a, 'photoWall.list', { id: 'wall' })).status, 403);
  const bytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF1sAAAAASUVORK5CYII=',
    'base64',
  );
  let next = 0;
  async function upload(who, data = bytes, mime = 'image/png') {
    const f = (
      await student(who, 'file.begin', {
        requestId: 'p' + ++next,
        name: '绘画.png',
        mime,
        size: data.length,
        channel: 'photo-wall.wall',
      })
    ).data;
    await student(who, 'file.append', { id: f.id, offset: 0, base64: data.toString('base64') });
    await student(who, 'file.finish', { id: f.id });
    return f.id;
  }
  const first = await upload(a);
  assert.equal(
    (await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileId: first })).status,
    403,
  );
  assert.equal(
    (await student(a, 'photoWall.submit', { id: 'other', group: 1, fileId: first })).status,
    400,
  );
  assert.equal(
    (await student(a, 'photoWall.submit', { id: 'wall', group: 9, fileId: first })).status,
    403,
  );
  assert.equal(
    (await student(a, 'photoWall.submit', { id: 'wall', group: 1, fileId: first })).status,
    200,
  );
  await teacher('group.assign',{participantId:b.participantId,groupName:'甲'});
  const fake = await upload(b, Buffer.alloc(40, 65));
  assert.equal(
    (await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileId: fake })).status,
    400,
  );
  assert.equal((await teacher('photoWall.list', { id: 'wall' })).photos[0].fileId, first);
  const second = await upload(b);
  await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileId: second });
  assert.equal((await teacher('photoWall.list', { id: 'wall' })).photos.length, 1);
  assert.equal(
    (await teacher('photoWall.list', { id: 'wall' })).photos[0].participantId,
    b.participantId,
  );
  await assert.rejects(() => teacher('file.status', { id: first }));
  assert.equal((await teacher('photoWall.list', { id: 'other' })).photos.length, 0);
  await teacher('photoWall.configure', {
    id: 'wall',
    title: '多图',
    groups: 8,
    multiple: true,
    minPhotos: 2,
    maxPhotos: 3,
  });
  await assert.rejects(() =>
    teacher('photoWall.configure', {
      id: 'wall',
      title: '坏配置',
      groups: 8,
      multiple: true,
      minPhotos: 4,
      maxPhotos: 3,
    }),
  );
  const c = await upload(b),
    d = await upload(b),
    e = await upload(b),
    f = await upload(b);
  for (const ids of [[c], [c, c], [c, d, e, f], [c, fake]]) {
    assert.equal(
      (await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileIds: ids })).status,
      400,
    );
    assert.equal((await teacher('photoWall.list', { id: 'wall' })).photos[0].fileId, second);
  }
  assert.equal(
    (await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileIds: [c, d] })).status,
    200,
  );
  assert.deepEqual(
    (await teacher('photoWall.list', { id: 'wall' })).photos[0].files.map((f) => f.fileId),
    [c, d],
  );
  await assert.rejects(() => teacher('file.status', { id: second }));
  await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileIds: [d, e] });
  await assert.rejects(() => teacher('file.status', { id: c }));
  assert.equal((await teacher('file.status', { id: d })).id, d);
  await teacher('file.remove', { id: d });
  assert.deepEqual(
    (await teacher('photoWall.list', { id: 'wall' })).photos[0].files.map((f) => f.fileId),
    [e],
  );
  const vid = await upload(
    b,
    require('node:fs').readFileSync('tests/fixtures/wall-portrait.webm'),
    'video/webm',
  );
  await teacher('photoWall.configure', {
    id: 'wall',
    title: '视频',
    groups: 8,
    mediaMode: 'video',
  });
  assert.equal(
    (await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileId: e })).status,
    400,
  );
  const poster = await upload(b);
  assert.equal(
    (
      await student(b, 'photoWall.submit', {
        id: 'wall',
        group: 1,
        fileIds: [vid],
        details: [{ fileId: vid, posterId: poster, width: 120, height: 240 }],
      })
    ).status,
    200,
  );
  let works = (await teacher('photoWall.list', { id: 'wall' })).photos.find((p) => p.group === 1);
  assert.equal(works.files[0].video, true);
  assert.equal(works.files[0].posterId, poster);
  await teacher('photoWall.configure', { id: 'wall', title: '照片', groups: 8 });
  assert.equal(
    (await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileId: vid })).status,
    400,
  );
  const mixedPhoto=await upload(b);
  await teacher('photoWall.configure', {
    id: 'wall',
    title: '混合',
    groups: 8,
    mediaMode: 'mixed',
    multiple: true,
    minPhotos: 1,
    maxPhotos: 3,
  });
  assert.equal(
    (
      await student(b, 'photoWall.submit', {
        id: 'wall',
        group: 1,
        fileIds: [vid, mixedPhoto],
        details: [{ fileId: vid, posterId: poster }],
      })
    ).status,
    200,
  );
  works = (await teacher('photoWall.list', { id: 'wall' })).photos.find((p) => p.group === 1);
  assert.equal(works.files.length, 2);
  await student(b, 'photoWall.submit', { id: 'wall', group: 1, fileId: mixedPhoto });
  await assert.rejects(() => teacher('file.status', { id: vid }));
  await assert.rejects(() => teacher('file.status', { id: poster }));
  await service.stop();
  await service.control('start', { localOnly: true });
  await assert.rejects(() => teacher('photoWall.list', { id: 'wall' }));
});
