const $=id=>document.getElementById(id), world=document.querySelector('.world');
let camera=null,mic=null,pc=null,dc=null,interval=null,deadline=0,curiosity=false,busy=false,userSpeaking=false,lastSpeech=0,lastFrame=0,lastCuriosity=0,lastPixels=null,epoch=0,ready=false,caption='';
const MAX_MS=5*60*1000, FRAME_MS=12000, CURIOSITY_MS=120000;
function say(s){$('caption').textContent=s;}function state(s){$('status').innerHTML='';const i=document.createElement('i');$('status').append(i,document.createTextNode(s));}
function send(event){if(dc?.readyState!=='open')return false;dc.send(JSON.stringify(event));return true;}
function closeConnection(){clearInterval(interval);interval=null;ready=false;try{dc?.close();pc?.close();}catch{}dc=pc=null;mic?.getTracks().forEach(t=>t.stop());mic=null;$('remote').srcObject=null;world.classList.remove('connected','speaking');busy=userSpeaking=curiosity=false;$('controls').hidden=true;$('connectPanel').hidden=false;$('connect').disabled=false;$('passcode').value='';$('mic').setAttribute('aria-pressed','false');$('mic').innerHTML='◉<small>Mute mic</small>';$('curious').setAttribute('aria-pressed','false');$('curious').innerHTML='✳<small>Curiosity off</small>';$('sound').hidden=true;}
function stop(message){epoch++;closeConnection();camera?.getTracks().forEach(t=>t.stop());camera=null;$('camera').srcObject=null;world.classList.remove('active');$('explore').hidden=true;$('welcome').hidden=false;$('preview').disabled=false;state('FIRST SIGHT');if(message){$('preview').textContent=message;}}
// Prefer the physical rear camera, not merely a browser preference.
async function getWorldCamera(){
  const media=navigator.mediaDevices;
  const size={width:{ideal:1920},height:{ideal:1080}};
  const mobile=/iPhone|iPad|iPod|Android/i.test(navigator.userAgent)||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const request=video=>media.getUserMedia({video:{...size,...video},audio:false});
  const constraintFailure=err=>['OverconstrainedError','ConstraintNotSatisfiedError','NotFoundError','DevicesNotFoundError'].includes(err.name);
  let stream;
  try{stream=await request({facingMode:{exact:'environment'}});}
  catch(err){if(!constraintFailure(err))throw err;}
  if(!stream){
    // Some browsers omit facingMode support but expose a rear camera by name.
    const devices=await media.enumerateDevices().catch(()=>[]);
    const rear=devices.find(d=>d.kind==='videoinput'&&/back|rear|environment|world/i.test(d.label));
    if(rear){
      try{stream=await request({deviceId:{exact:rear.deviceId}});}
      catch(err){if(!constraintFailure(err))throw err;}
    }
  }
  if(!stream){
    // Keep laptop preview working even if it has no rear camera.
    if(!mobile)return request({facingMode:{ideal:'environment'}});
    throw Error('Rear camera unavailable. Check Safari camera permissions and try again.');
  }
  const track=stream.getVideoTracks()[0];
  const settings=track?.getSettings?.()||{};
  if(mobile&&(settings.facingMode==='user'||/front|facetime|selfie/i.test(track?.label||''))){
    stream.getTracks().forEach(t=>t.stop());
    const devices=await media.enumerateDevices().catch(()=>[]);
    const rear=devices.find(d=>d.kind==='videoinput'&&/back|rear|environment|world/i.test(d.label));
    if(!rear)throw Error('Safari selected the front camera. Rear camera unavailable; try reopening Safari.');
    stream=await request({deviceId:{exact:rear.deviceId}});
    const selected=stream.getVideoTracks()[0];
    if(selected?.getSettings?.().facingMode==='user'||/front|facetime|selfie/i.test(selected?.label||'')){
      stream.getTracks().forEach(t=>t.stop());
      throw Error('Could not select the rear camera.');
    }
  }
  return stream;
}
async function preview(){const e=++epoch;$('preview').disabled=true;try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Use Safari on iPhone over HTTPS, or localhost on your Mac.');const stream=await getWorldCamera();if(e!==epoch){stream.getTracks().forEach(t=>t.stop());return;}camera=stream;$('camera').srcObject=camera;await $('camera').play();if(e!==epoch)return;world.classList.add('active');$('welcome').hidden=true;$('explore').hidden=false;state('LOCAL CAMERA');say('First sight. Ready when you are.');$('clock').textContent='00:00 / 05:00';}catch(err){if(e===epoch){stop();alert(err.message||'Camera permission denied.');}}finally{$('preview').disabled=false;}}
function snapshot(force=false){const video=$('camera'),c=$('canvas');if(!video.videoWidth||!ready)return false;const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));c.width=Math.round(video.videoWidth*scale);c.height=Math.round(video.videoHeight*scale);const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(video,0,0,c.width,c.height);const thumb=document.createElement('canvas');thumb.width=16;thumb.height=16;const tc=thumb.getContext('2d');tc.drawImage(c,0,0,16,16);const px=tc.getImageData(0,0,16,16).data;let diff=255;if(lastPixels){let sum=0;for(let i=0;i<px.length;i+=4)sum+=Math.abs(px[i]-lastPixels[i])+Math.abs(px[i+1]-lastPixels[i+1])+Math.abs(px[i+2]-lastPixels[i+2]);diff=sum/(16*16*3);}if(!force&&diff<9)return false;const sent=send({type:'conversation.item.create',item:{type:'message',role:'user',content:[{type:'input_text',text:'Silent visual context only. This is not a new conversational turn or a request for a description.'},{type:'input_image',image_url:c.toDataURL('image/jpeg',.72)}]}});if(sent){lastPixels=px;lastFrame=Date.now();}return sent;}
function ask(text){if(busy||userSpeaking||!ready)return false;send({type:'conversation.item.create',item:{type:'message',role:'user',content:[{type:'input_text',text}]}});if(send({type:'response.create'})){busy=true;lastSpeech=Date.now();return true;}return false;}
function eventHandler(ev){let m;try{m=JSON.parse(ev.data);}catch{return;}switch(m.type){case 'session.created':case 'session.updated':break;case 'input_audio_buffer.speech_started':userSpeaking=true;lastSpeech=Date.now();state('LISTENING');break;case 'input_audio_buffer.speech_stopped':userSpeaking=false;lastSpeech=Date.now();state('THINKING');break;case 'response.created':busy=true;caption='';world.classList.add('speaking');state('RESPONDING');break;case 'response.output_audio_transcript.delta':case 'response.audio_transcript.delta':caption+=m.delta||'';say(caption);break;case 'response.output_audio_transcript.done':case 'response.audio_transcript.done':if(m.transcript)say(m.transcript);break;case 'response.done':busy=false;lastSpeech=Date.now();world.classList.remove('speaking');state('EXPLORING');if(m.response?.status==='failed')say(m.response.status_details?.error?.message||'AI response failed.');break;case 'error':busy=false;world.classList.remove('speaking');say(m.error?.message||'AI session error.');break;}}
function tick(){const now=Date.now(),remaining=deadline-now;if(remaining<=0){stop('Explore again ↗');return;}const secs=Math.floor((MAX_MS-remaining)/1000);$('clock').textContent=`${String(Math.floor(secs/60)).padStart(2,'0')}:${String(secs%60).padStart(2,'0')} / 05:00`;if(!ready||busy||userSpeaking)return;if(now-lastFrame>=FRAME_MS){snapshot();}if(curiosity&&now-lastCuriosity>=CURIOSITY_MS&&now-lastSpeech>=60000){lastCuriosity=now;ask('Optional conversational initiative: introduce a short, fresh thought or question about our conversation or a different interesting subject. Do not describe the camera view or list objects.');}}
async function connect(){if(!camera||pc)return;const pass=$('passcode').value;if(!pass){say('Enter your private passcode first.');return;}const e=++epoch;$('connect').disabled=true;state('CONNECTING');say('Opening a window to the world…');try{const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});if(e!==epoch){stream.getTracks().forEach(t=>t.stop());return;}mic=stream;const p=new RTCPeerConnection();pc=p;const a=$('remote');p.ontrack=ev=>{if(e!==epoch)return;a.srcObject=ev.streams[0]||new MediaStream([ev.track]);a.play().catch(()=>{$('sound').hidden=false;});};p.onconnectionstatechange=()=>{if(e!==epoch)return;if(p.connectionState==='failed'||p.connectionState==='closed'){closeConnection();state('LOCAL CAMERA');say('Connection ended. You can reconnect.');}};mic.getTracks().forEach(t=>p.addTrack(t,mic));const d=p.createDataChannel('oai-events');dc=d;d.onmessage=eventHandler;d.onopen=()=>{if(e!==epoch)return;ready=true;world.classList.add('connected');$('connectPanel').hidden=true;$('controls').hidden=false;state('EXPLORING');lastPixels=null;lastFrame=0;lastSpeech=lastCuriosity=Date.now();deadline=Date.now()+MAX_MS;interval=setInterval(tick,1000);snapshot(true);ask('Greet me naturally as Kara, a companion joining me for an outing. Do not describe the camera view. Just say hello.');};d.onclose=()=>{if(e===epoch&&ready){closeConnection();state('LOCAL CAMERA');say('Connection ended.');}};const offer=await p.createOffer();await p.setLocalDescription(offer);const r=await fetch('/.netlify/functions/session',{method:'POST',headers:{'Content-Type':'application/sdp','X-Explore-Passcode':pass},body:offer.sdp,signal:AbortSignal.timeout(30000)});const answer=await r.text();if(e!==epoch)return;if(r.status===404)throw Error('AI connection function is missing. Deploy the full package with Netlify CLI or Git, not just the public folder.');if(!r.ok)throw Error(answer);await p.setRemoteDescription({type:'answer',sdp:answer});setTimeout(()=>{if(e===epoch&&!ready&&pc){closeConnection();state('LOCAL CAMERA');say('Connection timed out. Try again.');}},20000);}catch(err){if(e===epoch){closeConnection();state('LOCAL CAMERA');say(err.message||'Could not connect.');}}}
$('preview').onclick=preview;$('connect').onclick=connect;$('stop').onclick=()=>stop();$('mic').onclick=()=>{if(!mic)return;const mute=mic.getAudioTracks()[0].enabled;mic.getAudioTracks().forEach(t=>t.enabled=!mute);$('mic').setAttribute('aria-pressed',String(mute));$('mic').innerHTML=mute?'◉<small>Unmute mic</small>':'◉<small>Mute mic</small>';};$('look').onclick=()=>{if(busy||userSpeaking){say('One moment — finish the conversation first.');return;}if(snapshot(true))ask('Look at this latest image. Tell me something interesting about what you can actually see.');};$('curious').onclick=()=>{curiosity=!curiosity;$('curious').setAttribute('aria-pressed',String(curiosity));$('curious').innerHTML=`✳<small>Curiosity ${curiosity?'on':'off'}</small>`;if(curiosity)lastCuriosity=Date.now();};$('sound').onclick=()=>{$('remote').play().then(()=>$('sound').hidden=true).catch(()=>say('Tap again to enable audio.'));};document.addEventListener('visibilitychange',()=>{if(document.hidden&&camera)stop();});window.addEventListener('pagehide',()=>stop());
