const assert = require('node:assert/strict');
const { hash } = require('../../electron/trace-client.cjs');
function mockTrace() {
  const calls = [],
    batches = new Map(),
    receipts = new Map(),
    operations = new Map();
  let generation = 'gen-1',
    revision = 0,
    version = 0,
    closed = false,
    loseSubmission = false,
    rejectSubmission = false,
    closeFailure = false,
    invalidTarget = null,
    superseded = false,
    free = false;
  const groups = [
    { targetId: 'g1', number: '01', name: '第一组', studentIds: [] },
    { targetId: 'g2', number: '1', name: '第二组', studentIds: [] },
  ];
  const deadlineAt = new Date(Date.now() + 60000).toISOString();
  const response = (data, status = 200, headers = {}) =>
    new Response(JSON.stringify({ protocolVersion: 2, storeGeneration: generation, ...data }), {
      status,
      headers,
    });
  const error = (code, status = 409) => response({ error: { code, message: code } }, status);
  const fetchImpl = async (url, options) => {
    const route = new URL(url).pathname.replace('/api/integration/v2', ''),
      body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ route, body, headers: options.headers });
    if (route === '/capabilities')
      return response({
        serverTime: new Date().toISOString(),
        supportedProtocols: [2],
        limits: { maxRequestBodyBytes: 262144, maxBatchSubjects: 200 },
        features: {
          groupSnapshots: true,
          manualStudentSubmit: true,
          closeFreezesGroups: true,
          transportBatches: true,
          requiresWholeClass: false,
        },
      });
    if (route === '/pairing/request')
      return response({
        requestId: 'request',
        claimSecret: 'SECRET',
        verificationCode: '123456',
        expiresAt: new Date(Date.now() + 300000).toISOString(),
      });
    if (route === '/pairing/claim') return response({ token: 'TOKEN', scopes: {} });
    assert.equal(options.headers.Authorization, 'Bearer TOKEN');
    if ((body?.storeGeneration || options.headers['X-Trace-Generation']) !== generation)
      return error('STORE_RESTORED');
    if (route === '/catalog')
      return response({
        classes: [{ id: 'c', name: '测试班' }],
        sessions: [
          {
            id: 's',
            classId: 'c',
            title: '测试课堂',
            status: closed ? 'closed' : 'open',
            groupMode: free ? 'free' : 'predefined',
            groupRevision: 0,
            groups,
            groupSnapshotId: closed ? 'final' : null,
          },
        ],
        assignments: [
          {
            id: 'a',
            sessionId: 's',
            title: '投票作业',
            targetType: 'group',
            windowId: 'w',
            deadlineAt,
            maxVersions: 1,
            archiveRevision: revision,
          },
        ],
      });
    if(route==='/groups/resolve'){
      const norm=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
      let g=groups.find(g=>norm(g.number)===norm(body.number));
      if(!g){if(closed)return error('GROUPS_FROZEN');g={targetId:'g'+(groups.length+1),number:body.number.trim(),name:'第'+body.number.trim()+'组',studentIds:[]};groups.push(g);}
      return response({targetId:g.targetId,displayNumber:g.number});
    }
    if (route.startsWith('/sessions/')) {
      if (closeFailure) throw Error('offline');
      if (operations.has(body.operationId)) {
        assert.deepEqual(operations.get(body.operationId).body, body);
        return response(operations.get(body.operationId).result);
      }
      assert.deepEqual(
        Object.keys(body).sort(),
        [
          'protocolVersion',
          'storeGeneration',
          'operationId',
          'expectedGroupRevision',
          'groups',
          'trigger',
        ].sort(),
      );
      const final = route.endsWith('/close');
      assert.ok(['teacher', 'student'].includes(body.trigger.role));
      if (final) assert.equal(body.trigger.role, 'teacher');
      if (closed && !final) return error('GROUPS_FROZEN');
      closed ||= final;
      const result = {
        sessionId: 's',
        groupRevision: 0,
        status: closed ? 'closed' : 'open',
        closedAt: closed ? new Date().toISOString() : null,
        snapshot: {
          id: final ? 'final' : 'snapshot-' + body.operationId,
          kind: final ? 'final' : 'at_submission',
          createdAt: new Date().toISOString(),
          groups,
        },
      };
      operations.set(body.operationId, { body, result });
      return response(result);
    }
    if (route === '/batches') {
      if (batches.has(body.batchId)) {
        assert.deepEqual(batches.get(body.batchId).body, body);
        return response({ batch: batches.get(body.batchId).batch, duplicate: true });
      }
      if (body.expectedArchiveRevision !== revision) return error('ARCHIVE_ORDER_CONFLICT');
      if (body.trigger.role === 'student')
        assert.ok(body.entries.every((e) => e.targetId === body.trigger.subjectId));
      assert.ok(body.entries.length > 0);
      assert.ok(!('no_answer' in body));
      const batch = {
        id: body.batchId,
        assignmentId: 'a',
        archiveRevision: ++revision,
        status: 'pending',
        entries: body.entries.map((e) => ({ ...e, version: ++version, state: 'pending' })),
      };
      batches.set(body.batchId, { body, batch });
      return response({ batch });
    }
    if (route.startsWith('/receipts/')) {
      const r = receipts.get(route.split('/').at(-1));
      return r ? response(r) : error('RESOURCE_NOT_FOUND', 404);
    }
    if (route === '/submissions') {
      if (rejectSubmission) return error('TEMPORARILY_UNAVAILABLE', 503);
      const b = batches.get(body.batchId),
        e = b?.batch.entries.find((e) => e.eventId === body.eventId);
      assert.ok(e);
      if(e.targetId===invalidTarget)return error('INVALID_REQUEST',400);
      assert.equal(hash(body.payload), e.payloadSha256);
      for (const option of JSON.parse(body.payload).options || []) {
        assert.deepEqual(Object.keys(option).sort(), ['id', 'text']);
        assert.equal(typeof option.text, 'string');
      }
      const r = {
        batchId: body.batchId,
        eventId: e.eventId,
        recordId: 'r-' + e.version,
        version: e.version,
        disposition: 'stored',
        persisted: true,
        everPersisted: true,
        retained: true,
        terminal: true,
        isCurrent: true,
        currentRecordId: 'r-' + e.version,
      };
      if(superseded)Object.assign(r,{recordId:null,disposition:'superseded',persisted:false,everPersisted:false,retained:false,isCurrent:false,currentRecordId:'newer'});
      receipts.set(e.eventId, r);
      if (loseSubmission) {
        loseSubmission = false;
        throw Error('lost response after commit');
      }
      return response(r);
    }
    if (route.endsWith('/complete')) {
      const b = batches.get(route.split('/')[2]);
      assert.ok(b.batch.entries.every((e) => receipts.has(e.eventId)));
      b.batch.status = 'complete';
      return response({ batch: b.batch });
    }
    if (route.endsWith('/cancel')) {
      const b = batches.get(route.split('/')[2]);
      return b
        ? response({ batch: { ...b.batch, status: 'cancelled' } })
        : error('RESOURCE_NOT_FOUND', 404);
    }
    throw Error('Unexpected route ' + route);
  };
  return {
    fetchImpl,
    calls,
    batches,
    receipts,
    deadlineAt,
    groups,
    setGeneration: (g) => (generation = g),
    setLoseSubmission: (v) => (loseSubmission = v),
    setRejectSubmission: (v) => (rejectSubmission = v),
    setCloseFailure: (v) => (closeFailure = v),
    setInvalidTarget: v=>invalidTarget=v,
    setSuperseded:v=>superseded=v,
    setFree:v=>free=v,
  };
}

module.exports = { mockTrace };
