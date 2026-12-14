/** Shared browser SDK, serialized into exports and the student SDK. No server credentials in packages. */
export function createClassroomTransport(request) {
    const encode = (bytes) => {
        let text = '';
        for (let i = 0; i < bytes.length; i += 8192)
            text += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(text);
    };
    const decode = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join('');
    const aborted = (signal) => {
        if (signal?.aborted)
            throw new DOMException('已取消', 'AbortError');
    };
    async function upload(file, options = {}) {
        const state = options.id
            ? await request('file.status', { id: options.id })
            : await request('file.begin', {
                requestId: options.requestId || id(),
                name: file.name || options.name || 'file',
                mime: file.type || 'application/octet-stream',
                size: file.size,
                channel: options.channel || 'default',
                recipients: options.recipients || ['teacher'],
            });
        if (state.size !== file.size)
            throw Error('续传文件大小不符');
        let offset = state.received;
        while (offset < file.size) {
            aborted(options.signal);
            const bytes = new Uint8Array(await file.slice(offset, offset + 1024 * 1024).arrayBuffer());
            const next = await request('file.append', { id: state.id, offset, base64: encode(bytes) });
            offset = next.received;
            options.onProgress?.({ id: state.id, loaded: offset, total: file.size });
        }
        return request('file.finish', { id: state.id, sha256: options.sha256 });
    }
    async function* read(fileId, options = {}) {
        let offset = options.offset || 0;
        for (;;) {
            aborted(options.signal);
            const part = await request('file.read', { id: fileId, offset, length: 1024 * 1024 });
            const bytes = decode(part.base64);
            if (bytes.length) {
                offset += bytes.length;
                yield bytes;
                options.onProgress?.({ loaded: offset, total: part.available });
            }
            if (part.complete && offset === part.available)
                return;
            if (!bytes.length)
                await new Promise((r) => setTimeout(r, 300));
        }
    }
    async function download(fileId, options = {}) {
        const meta = await request('file.status', { id: fileId }), parts = [];
        for await (const part of read(fileId, options))
            parts.push(part);
        return new Blob(parts, { type: meta.mime });
    }
    function subscribe(listener, onError = () => { }) {
        let cursor = 0, stopped = false, running = false;
        const poll = async () => {
            if (stopped || running)
                return;
            running = true;
            try {
                const result = await request('events', { after: cursor });
                if (stopped)
                    return;
                if (result.reset)
                    listener({ type: 'events.reset', namespace: 'openclass.transport.v1' });
                for (const e of result.events)
                    listener(e);
                cursor = result.cursor;
            }
            catch (e) {
                if (!stopped)
                    onError(e);
            }
            finally {
                running = false;
            }
        };
        const timer = setInterval(poll, 1000);
        void poll();
        return () => {
            stopped = true;
            clearInterval(timer);
        };
    }
    async function playStream(fileId, video, options = {}) {
        const manifest = await request('stream.manifest', { id: fileId });
        if (typeof MediaSource === 'undefined' || !MediaSource.isTypeSupported(manifest.mime))
            throw Error('此浏览器不支持指定媒体编码');
        const source = new MediaSource(), url = URL.createObjectURL(source), controller = new AbortController();
        video.src = url;
        const ready = new Promise((resolve, reject) => {
            source.addEventListener('sourceopen', async () => {
                try {
                    const buffer = source.addSourceBuffer(manifest.mime);
                    for await (const bytes of read(fileId, { signal: controller.signal })) {
                        await new Promise((done, fail) => {
                            const cleanup = () => {
                                buffer.removeEventListener('updateend', ok);
                                buffer.removeEventListener('error', bad);
                            };
                            const ok = () => {
                                cleanup();
                                done();
                            }, bad = () => {
                                cleanup();
                                fail(Error('媒体分段解码失败'));
                            };
                            buffer.addEventListener('updateend', ok);
                            buffer.addEventListener('error', bad);
                            try {
                                buffer.appendBuffer(bytes);
                            }
                            catch (e) {
                                cleanup();
                                fail(e);
                            }
                        });
                        if (options.autoplay)
                            void video.play().catch(() => { });
                    }
                    if (source.readyState === 'open')
                        source.endOfStream();
                    resolve();
                }
                catch (e) {
                    reject(e);
                }
            }, { once: true });
        });
        return {
            ready,
            stop: () => {
                controller.abort();
                video.pause();
                video.removeAttribute('src');
                video.load();
                URL.revokeObjectURL(url);
            },
        };
    }
    async function capture(constraints) {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
            throw Error('摄像头和麦克风需要受信任HTTPS或localhost，并由用户授权');
        return navigator.mediaDevices.getUserMedia(constraints);
    }
    async function record(stream, options = {}) {
        const mime = options.mime || 'video/webm;codecs=vp8,opus';
        if (!MediaRecorder.isTypeSupported(mime))
            throw Error('此浏览器不支持录制指定编码');
        const state = await request('stream.begin', {
            requestId: id(),
            name: options.name || '实时录制',
            mime,
            channel: options.channel || 'default',
            recipients: options.recipients || ['teacher'],
        });
        const recorder = new MediaRecorder(stream, { mimeType: mime }), queue = [];
        let offset = 0, queued = 0, draining = false, failure;
        const drain = async () => {
            if (draining)
                return;
            draining = true;
            try {
                while (queue.length) {
                    const blob = queue.shift();
                    for (let at = 0; at < blob.size; at += 1024 * 1024) {
                        const bytes = new Uint8Array(await blob.slice(at, at + 1024 * 1024).arrayBuffer());
                        const result = await request('stream.append', {
                            id: state.id,
                            offset,
                            base64: encode(bytes),
                        });
                        offset = result.received;
                    }
                    queued -= blob.size;
                }
            }
            catch (e) {
                failure = e;
                options.onError?.(e);
                if (recorder.state !== 'inactive')
                    recorder.stop();
            }
            finally {
                draining = false;
            }
        };
        recorder.ondataavailable = (e) => {
            if (!e.data.size || failure)
                return;
            queued += e.data.size;
            if (queued > 16 * 1024 * 1024) {
                failure = Error('上传速度不足，已停止录制以防内存增长');
                options.onError?.(failure);
                if (recorder.state !== 'inactive')
                    recorder.stop();
                return;
            }
            queue.push(e.data);
            void drain();
        };
        recorder.start(1000);
        return {
            id: state.id,
            stop: async () => {
                if (recorder.state !== 'inactive')
                    await new Promise((done) => {
                        recorder.addEventListener('stop', () => done(), { once: true });
                        recorder.stop();
                    });
                while (draining || (queue.length && !failure))
                    await new Promise((r) => setTimeout(r, 20));
                if (failure)
                    throw failure;
                return request('stream.finish', { id: state.id });
            },
        };
    }
    async function peer(callId, initiator, local, onStream = () => { }) {
        const pc = new RTCPeerConnection({ iceServers: [] });
        let closed = false, cursor = 0, running = false, offered = false;
        const pending = [];
        local?.getTracks().forEach((t) => pc.addTrack(t, local));
        pc.ontrack = (e) => onStream(e.streams[0] || new MediaStream([e.track]));
        let signalError;
        pc.onicecandidate = (e) => {
            if (e.candidate)
                void request('rtc.signal', {
                    id: callId,
                    type: 'candidate',
                    value: e.candidate.toJSON(),
                }).catch((e) => {
                    signalError = e;
                });
        };
        const poll = async () => {
            if (closed || running)
                return;
            running = true;
            try {
                const result = await request('rtc.poll', { id: callId, after: cursor });
                if (initiator && result.state === 'accepted' && !offered) {
                    offered = true;
                    const offer = await pc.createOffer({
                        offerToReceiveAudio: true,
                        offerToReceiveVideo: true,
                    });
                    await pc.setLocalDescription(offer);
                    await request('rtc.signal', { id: callId, type: 'offer', value: offer });
                }
                for (const s of result.signals) {
                    if (s.type === 'candidate') {
                        if (pc.remoteDescription)
                            await pc.addIceCandidate(s.value);
                        else
                            pending.push(s.value);
                    }
                    else {
                        await pc.setRemoteDescription(s.value);
                        for (const c of pending.splice(0))
                            await pc.addIceCandidate(c);
                        if (s.type === 'offer') {
                            const answer = await pc.createAnswer();
                            await pc.setLocalDescription(answer);
                            await request('rtc.signal', { id: callId, type: 'answer', value: answer });
                        }
                    }
                }
                cursor = result.cursor;
            }
            catch (e) {
                signalError = e;
                if ([401, 403, 404].includes(e?.status)) {
                    closed = true;
                    clearInterval(timer);
                    pc.close();
                }
            }
            finally {
                running = false;
            }
        };
        const timer = setInterval(poll, 300);
        void poll();
        return {
            id: callId,
            connection: pc,
            get error() {
                return signalError;
            },
            close: async () => {
                closed = true;
                clearInterval(timer);
                pc.close();
                await request('rtc.close', { id: callId }).catch(() => { });
            },
        };
    }
    return {
        request,
        upload,
        read,
        download,
        subscribe,
        playStream,
        capture,
        record,
        beginStream: (options) => request('stream.begin', { requestId: id(), name: 'stream', ...options }),
        appendStream: (fileId, offset, bytes) => request('stream.append', { id: fileId, offset, base64: encode(bytes) }),
        finishStream: (fileId) => request('stream.finish', { id: fileId }),
        openPeer: async (target, kind, local, onStream) => {
            const call = await request('rtc.open', { target, kind });
            return peer(call.id, true, local, onStream);
        },
        startPeer: (callId, local, onStream) => peer(callId, true, local, onStream),
        acceptPeer: async (callId, local, onStream) => {
            await request('rtc.accept', { id: callId });
            return peer(callId, false, local, onStream);
        },
    };
}
