// The terminal Responses object still drives tools, usage, receipts and integrity.
export async function readModelRound(response, onDelta, textOnly = false) {
  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream')) return response.json();
  let final, pending = '', emitted = false;
  const phases = new Map();
  // Office (01.12.2026): a broken round says whether any of its text already reached the person (then it cannot run
  // again without repeating that text) and which code the provider gave, for the diagnostics of the run.
  const broken = (message, code) => Object.assign(new Error(message), {
    emitted, stream_code: String(code || '').replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 60)
  });
  try {
  await readEvents(response.body, event => {
    if (event.type === 'response.output_item.added') phases.set(event.output_index, event.item?.phase);
    if (event.type === 'response.output_text.delta') {
      const phase = phases.get(event.output_index);
      if (phase === 'commentary') return;
      if (textOnly || phase === 'final_answer') {
        onDelta(event.delta);
        emitted = true;
      } else pending += event.delta;
    }
    if (['response.completed','response.incomplete','response.failed'].includes(event.type)) final = event.response;
    if (event.type === 'error') throw broken('model_stream_failed', event.code || event.error?.code);
  });
  } catch (error) {
    if (error && typeof error === 'object' && !('emitted' in error)) Object.assign(error, {emitted});
    throw error;
  }
  if (!final) throw broken('model_stream_interrupted');
  if (pending && !emitted && final.status === 'completed' && !final.output?.some(x => x.type === 'function_call')) onDelta(pending);
  return final;
}

async function readEvents(stream, consume) {
  if (!stream) throw new Error('empty_event_stream');
  const reader = stream.getReader(), decoder = new TextDecoder();
  let buffer = '';
  const flush = () => {
    let match;
    while ((match = /\r?\n\r?\n/.exec(buffer))) {
      const frame = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
      if (data && data !== '[DONE]') consume(JSON.parse(data));
    }
  };
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      buffer += decoder.decode(value,{stream:true});
      flush();
    }
    buffer += decoder.decode()+'\n\n'; flush();
  } finally { reader.releaseLock(); }
}

/** @param {object} args
 * @param {(emit: (delta:string)=>void, progress: (phase:string)=>void)=>Promise<Response>} args.execute
 * @param {(terminal: any)=>Promise<void>} args.save @param {Record<string,string>} args.headers
 * @param {(task:Promise<void>)=>void} [args.keepAlive] @param {number} [args.heartbeatMs] */
export function finalRoundResponse({execute,save,headers,keepAlive,heartbeatMs=15000}) {
  const encoder = new TextEncoder();
  let connected = true, lastSent = Date.now(), heartbeat = null;
  const stream = new ReadableStream({
    start(controller) {
      const write = text => {
        if (connected) try { controller.enqueue(encoder.encode(text)); lastSent = Date.now(); } catch { connected=false; }
      };
      const send = (event, value) => write('event: '+event+'\ndata: '+JSON.stringify(value)+'\n\n');
      // Office (01.12.2026): a round can think for minutes without any text. A comment line after 15 s of silence keeps
      // the connection from being closed on the way; the app skips comment lines. `progress` names what she is doing.
      heartbeat = setInterval(() => { if (Date.now() - lastSent >= heartbeatMs) write(': ping\n\n'); }, Math.max(10, Math.round(heartbeatMs / 3)));
      const task = (async()=>{
        try {
          const response = await execute(delta=>{if(delta)send('delta',{text:delta})},
            phase=>{if(phase)send('progress',{phase:String(phase).slice(0,40)})});
          const terminal = {status:response.status,body:await response.json()};
          // The turn already ran and the server already wrote its answer: a failed copy for recovery
          // must not turn a delivered result into an error (review of PR #310).
          try { await save(terminal); } catch { /* recovery falls back to the conversation itself */ }
          send(response.ok?'final':'error', terminal.body);
        } catch {
          send('error',{error:'final_round_unavailable',message:'No pude verificar el resultado. Comprueba el chat antes de repetir la petición.'});
        } finally { clearInterval(heartbeat); if(connected)controller.close(); }
      })();
      keepAlive?.(task);
    },
    cancel(){connected=false;clearInterval(heartbeat)}
  });
  return new Response(stream,{headers:{...headers,'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
}
