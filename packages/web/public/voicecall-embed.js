"use strict";var VoiceCallEmbed=(()=>{var G=Object.defineProperty;var oe=Object.getOwnPropertyDescriptor;var ae=Object.getOwnPropertyNames;var se=Object.prototype.hasOwnProperty;var re=(r,n,e)=>n in r?G(r,n,{enumerable:!0,configurable:!0,writable:!0,value:e}):r[n]=e;var ce=(r,n)=>{for(var e in n)G(r,e,{get:n[e],enumerable:!0})},le=(r,n,e,t)=>{if(n&&typeof n=="object"||typeof n=="function")for(let i of ae(n))!se.call(r,i)&&i!==e&&G(r,i,{get:()=>n[i],enumerable:!(t=oe(n,i))||t.enumerable});return r};var de=r=>le(G({},"__esModule",{value:!0}),r);var s=(r,n,e)=>re(r,typeof n!="symbol"?n+"":n,e);var ve={};ce(ve,{VoiceClient:()=>P,init:()=>ne});var p={AUTH_CHECK:"auth:check",AUTH_SIGNUP:"auth:signup",AUTH_LOGIN:"auth:login",AUTH_VERIFY:"auth:verify",AUTH_LOGOUT:"auth:logout",REGISTER:"register",USER_LOOKUP:"user:lookup",ONLINE_COUNT:"presence:count",CALL_INVITE:"call:invite",CALL_INCOMING:"call:incoming",CALL_ACCEPT:"call:accept",CALL_ACCEPTED:"call:accepted",CALL_DECLINE:"call:decline",CALL_HANGUP:"call:hangup",CALL_ENDED:"call:ended",ROOM_JOIN:"room:join",ROOM_LEAVE:"room:leave",ROOM_PEER_JOINED:"room:peer-joined",ROOM_PEER_LEFT:"room:peer-left",PEER_STATE:"peer:state",PEER_STATE_CHANGED:"peer:state-changed",RTC_OFFER:"rtc:offer",RTC_ANSWER:"rtc:answer",RTC_ICE_CANDIDATE:"rtc:ice-candidate"};function W(){let r="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",n=e=>Array.from({length:e},()=>r[Math.floor(Math.random()*r.length)]).join("");return`${n(4)}-${n(4)}`}function te(){let r="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";return`SQUAD-${Array.from({length:4},()=>r[Math.floor(Math.random()*r.length)]).join("")}`}function x(r){return r.trim().toUpperCase()}var H=class{constructor(){s(this,"listeners",new Map)}on(n,e){let t=this.listeners.get(n);return t||(t=new Set,this.listeners.set(n,t)),t.add(e),()=>this.off(n,e)}off(n,e){this.listeners.get(n)?.delete(e)}emit(n,e){let t=this.listeners.get(n);if(t)for(let i of t)i(e)}removeAllListeners(){this.listeners.clear()}};var B=class{constructor(n={},e={}){s(this,"audioCtx",null);s(this,"rawLocalStream",null);s(this,"processedStream",null);s(this,"localAnalyser",null);s(this,"localSource",null);s(this,"localHighPass",null);s(this,"localLowPass",null);s(this,"localCompressor",null);s(this,"localGateGain",null);s(this,"localDestination",null);s(this,"localData",null);s(this,"localLastSpeaking",!1);s(this,"lastVoiceAt",0);s(this,"remoteEntries",new Map);s(this,"rafId",null);s(this,"muted",!1);s(this,"deafened",!1);s(this,"currentDeviceId");s(this,"audioOptions");s(this,"onLocalSpeaking");s(this,"onRemoteSpeaking");this.audioOptions={echoCancellation:n.echoCancellation??!0,noiseSuppression:n.noiseSuppression??!0,autoGainControl:n.autoGainControl??!0,enhancedNoiseCancellation:n.enhancedNoiseCancellation??!0},this.onLocalSpeaking=e.onLocalSpeaking,this.onRemoteSpeaking=e.onRemoteSpeaking}async unlockAudio(){if(!this.audioCtx){let n=window.AudioContext||window.webkitAudioContext;n&&(this.audioCtx=new n)}if(this.audioCtx&&this.audioCtx.state==="suspended")try{await this.audioCtx.resume()}catch{}for(let n of this.remoteEntries.values())n.audioEl.play().catch(()=>{})}async ensureLocalStream(){await this.unlockAudio();let n=this.processedStream??this.rawLocalStream;if(n&&n.getAudioTracks().some(i=>i.readyState==="live"))return n;if(!navigator.mediaDevices?.getUserMedia)throw new Error("Microphone access is unavailable. Use HTTPS (e.g. ngrok) on phones or localhost on PC.");let e;try{let i={audio:{deviceId:this.currentDeviceId?{exact:this.currentDeviceId}:void 0,echoCancellation:this.audioOptions.echoCancellation,noiseSuppression:this.audioOptions.noiseSuppression,autoGainControl:this.audioOptions.autoGainControl,channelCount:{ideal:1},sampleRate:{ideal:48e3}},video:!1};e=await navigator.mediaDevices.getUserMedia(i)}catch(i){try{e=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:this.audioOptions.echoCancellation,noiseSuppression:this.audioOptions.noiseSuppression,autoGainControl:this.audioOptions.autoGainControl},video:!1})}catch{try{e=await navigator.mediaDevices.getUserMedia({audio:!0,video:!1})}catch{throw i}}}this.rawLocalStream=e;let t=this.buildLocalProcessingGraph(e);return this.processedStream=t,this.applyMuteState(),this.startMeterLoop(),t}async setOptions(n){let e=this.audioOptions.enhancedNoiseCancellation;this.audioOptions={...this.audioOptions,...n};let t=this.rawLocalStream?.getAudioTracks()[0];if(t)try{await t.applyConstraints({echoCancellation:this.audioOptions.echoCancellation,noiseSuppression:this.audioOptions.noiseSuppression,autoGainControl:this.audioOptions.autoGainControl})}catch{}return this.rawLocalStream&&n.enhancedNoiseCancellation!==void 0&&n.enhancedNoiseCancellation!==e?(this.disconnectLocalGraph(),this.processedStream=this.buildLocalProcessingGraph(this.rawLocalStream),this.applyMuteState(),this.processedStream):null}async setInputDevice(n){return this.currentDeviceId=n,this.rawLocalStream?(this.stopLocalStream(),this.ensureLocalStream()):null}async listAudioInputs(){return navigator.mediaDevices?.enumerateDevices?(await navigator.mediaDevices.enumerateDevices()).filter(e=>e.kind==="audioinput"):[]}setMuted(n){this.muted=n,this.applyMuteState(),n&&this.localLastSpeaking&&(this.localLastSpeaking=!1,this.onLocalSpeaking?.(!1,0))}setDeafened(n){this.deafened=n;for(let e of this.remoteEntries.values())e.audioEl.muted=n}setPeerVolume(n,e){let t=Math.max(0,Math.min(1,e)),i=this.remoteEntries.get(n);i&&(i.volume=t,i.audioEl.volume=t)}getPeerVolume(n){return this.remoteEntries.get(n)?.volume??.6}attachRemoteStream(n,e){let t=this.remoteEntries.get(n);if(t&&t.stream===e)return;t&&this.detachRemoteStream(n);let i=document.createElement("audio");i.srcObject=e,i.autoplay=!0,i.setAttribute("playsinline","true"),i.volume=.6,i.muted=this.deafened,i.play().catch(()=>{});let o={stream:e,audioEl:i,volume:.6,lastSpeaking:!1};if(this.audioCtx)try{let a=this.audioCtx.createMediaStreamSource(e),c=this.audioCtx.createAnalyser();c.fftSize=256,c.smoothingTimeConstant=.5,a.connect(c),o.source=a,o.analyser=c,o.data=new Uint8Array(new ArrayBuffer(c.frequencyBinCount))}catch{}this.remoteEntries.set(n,o),this.startMeterLoop()}detachRemoteStream(n){let e=this.remoteEntries.get(n);e&&(e.audioEl.pause(),e.audioEl.srcObject=null,e.source?.disconnect(),this.remoteEntries.delete(n),e.lastSpeaking&&this.onRemoteSpeaking?.(n,!1,0))}stopLocalStream(){if(this.disconnectLocalGraph(),this.processedStream=null,this.rawLocalStream){for(let n of this.rawLocalStream.getTracks())n.stop();this.rawLocalStream=null}this.localLastSpeaking&&(this.localLastSpeaking=!1,this.onLocalSpeaking?.(!1,0))}stopAll(){this.stopLocalStream();for(let n of Array.from(this.remoteEntries.keys()))this.detachRemoteStream(n);this.rafId!==null&&(cancelAnimationFrame(this.rafId),this.rafId=null)}getLocalStream(){return this.processedStream??this.rawLocalStream}applyMuteState(){if(this.rawLocalStream)for(let n of this.rawLocalStream.getAudioTracks())n.enabled=!this.muted;if(this.processedStream&&this.processedStream!==this.rawLocalStream)for(let n of this.processedStream.getAudioTracks())n.enabled=!this.muted}disconnectLocalGraph(){try{this.localSource?.disconnect(),this.localHighPass?.disconnect(),this.localLowPass?.disconnect(),this.localCompressor?.disconnect(),this.localGateGain?.disconnect(),this.localAnalyser?.disconnect()}catch{}this.localSource=null,this.localHighPass=null,this.localLowPass=null,this.localCompressor=null,this.localGateGain=null,this.localDestination=null,this.localAnalyser=null,this.localData=null}buildLocalProcessingGraph(n){if(!this.audioCtx)return n;try{this.disconnectLocalGraph();let e=this.audioCtx,t=e.createMediaStreamSource(n),i=e.createAnalyser();if(i.fftSize=256,i.smoothingTimeConstant=.5,this.localSource=t,this.localAnalyser=i,this.localData=new Uint8Array(new ArrayBuffer(i.frequencyBinCount)),!this.audioOptions.enhancedNoiseCancellation)return t.connect(i),n;let o=e.createBiquadFilter();o.type="highpass",o.frequency.value=110,o.Q.value=.7;let a=e.createBiquadFilter();a.type="lowpass",a.frequency.value=6500,a.Q.value=.7;let c=e.createDynamicsCompressor();c.threshold.value=-24,c.knee.value=18,c.ratio.value=3,c.attack.value=.006,c.release.value=.16;let l=e.createGain();l.gain.value=1;let h=e.createMediaStreamDestination();return t.connect(o),o.connect(a),a.connect(i),a.connect(l),l.connect(c),c.connect(h),this.localHighPass=o,this.localLowPass=a,this.localCompressor=c,this.localGateGain=l,this.localDestination=h,h.stream}catch{return n}}startMeterLoop(){if(this.rafId!==null)return;let n=()=>{if(this.localAnalyser&&this.localData&&!this.muted){let e=this.measureRms(this.localAnalyser,this.localData);if(this.localGateGain&&this.audioCtx&&this.audioOptions.enhancedNoiseCancellation){let i=performance.now();e>=.032?(this.lastVoiceAt=i,this.localGateGain.gain.setTargetAtTime(1,this.audioCtx.currentTime,.015)):e<.022&&i-this.lastVoiceAt>220&&this.localGateGain.gain.setTargetAtTime(.08,this.audioCtx.currentTime,.06)}let t=e>.045;(t!==this.localLastSpeaking||t)&&(this.localLastSpeaking=t,this.onLocalSpeaking?.(t,e))}for(let[e,t]of this.remoteEntries.entries()){if(!t.analyser||!t.data)continue;let i=this.measureRms(t.analyser,t.data),o=i>.045;(o!==t.lastSpeaking||o)&&(t.lastSpeaking=o,this.onRemoteSpeaking?.(e,o,i))}this.rawLocalStream||this.remoteEntries.size>0?this.rafId=requestAnimationFrame(n):this.rafId=null};this.rafId=requestAnimationFrame(n)}measureRms(n,e){n.getByteTimeDomainData(e);let t=0;for(let o=0;o<e.length;o++){let a=(e[o]-128)/128;t+=a*a}let i=Math.sqrt(t/e.length);return Math.min(1,i*2.5)}};var V=class{constructor(n){s(this,"peers",new Map);s(this,"iceServers",[]);s(this,"localStream",null);s(this,"callbacks");this.callbacks=n}setIceServers(n){this.iceServers=n}setLocalStream(n){if(this.localStream=n,!n)return;let e=n.getAudioTracks()[0];if(e)for(let{pc:t}of this.peers.values()){let i=t.getSenders().find(o=>o.track?.kind==="audio");i?i.replaceTrack(e).catch(()=>{}):t.addTrack(e,n)}}async createOffer(n){let e=this.getOrCreate(n),t=await e.pc.createOffer({offerToReceiveAudio:!0,offerToReceiveVideo:!1});await e.pc.setLocalDescription(t),this.callbacks.onOffer(n,t)}async handleOffer(n,e){let t=this.getOrCreate(n);await t.pc.setRemoteDescription(new RTCSessionDescription(e)),await this.flushCandidates(t);let i=await t.pc.createAnswer();await t.pc.setLocalDescription(i),this.callbacks.onAnswer(n,i)}async handleAnswer(n,e){let t=this.peers.get(n);t&&(await t.pc.setRemoteDescription(new RTCSessionDescription(e)),await this.flushCandidates(t))}async handleIceCandidate(n,e){let t=this.getOrCreate(n);if(t.pc.remoteDescription&&t.pc.remoteDescription.type)try{await t.pc.addIceCandidate(new RTCIceCandidate(e))}catch{}else t.pendingCandidates.push(e)}closePeer(n){let e=this.peers.get(n);e&&(e.pc.onicecandidate=null,e.pc.ontrack=null,e.pc.onconnectionstatechange=null,e.pc.close(),this.peers.delete(n))}closeAll(){for(let n of Array.from(this.peers.keys()))this.closePeer(n)}getOrCreate(n){let e=this.peers.get(n);if(e)return e;let t=new RTCPeerConnection({iceServers:this.iceServers}),i={pc:t,pendingCandidates:[]};if(this.localStream)for(let o of this.localStream.getTracks())t.addTrack(o,this.localStream);return t.onicecandidate=o=>{o.candidate&&this.callbacks.onIceCandidate(n,o.candidate.toJSON())},t.ontrack=o=>{let a=o.streams[0]??new MediaStream([o.track]);this.callbacks.onRemoteStream(n,a)},t.onconnectionstatechange=()=>{if(this.callbacks.onConnectionStateChange(n,t.connectionState),t.connectionState==="failed")try{t.restartIce()}catch{}},t.oniceconnectionstatechange=()=>{if(t.iceConnectionState==="failed")try{t.restartIce()}catch{}},this.peers.set(n,i),i}async flushCandidates(n){for(;n.pendingCandidates.length>0;){let e=n.pendingCandidates.shift();if(e)try{await n.pc.addIceCandidate(new RTCIceCandidate(e))}catch{}}}};function pe(r){let n=r.trim().replace(/\/+$/,"");if(!n)return`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/ws`;let e;try{e=new URL(n)}catch{return`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/ws`}return e.protocol==="http:"&&(e.protocol="ws:"),e.protocol==="https:"&&(e.protocol="wss:"),(e.pathname===""||e.pathname==="/")&&(e.pathname="/ws"),e.toString()}var z=class{constructor(n){s(this,"ws",null);s(this,"listeners",new Map);s(this,"pendingAcks",new Map);s(this,"nextId",1);s(this,"pingTimer",null);s(this,"url");s(this,"intentionallyClosed",!1);s(this,"connected",!1);this.url=pe(n)}connect(){return this.intentionallyClosed=!1,new Promise((n,e)=>{let t=new WebSocket(this.url);this.ws=t;let i=!1;t.onopen=()=>{this.connected=!0,this.startPing(),i=!0,n()},t.onerror=()=>{i||(i=!0,e(new Error(`Unable to connect to WebSocket server at ${this.url}`)))},t.onmessage=o=>{if(typeof o.data!="string"||o.data==="pong")return;let a;try{a=JSON.parse(o.data)}catch{return}if(a.t==="ack"&&typeof a.id=="number"){let c=this.pendingAcks.get(a.id);c&&(clearTimeout(c.timer),this.pendingAcks.delete(a.id),c.resolve(a.d));return}a.t==="event"&&typeof a.e=="string"&&this.dispatch(a.e,a.d)},t.onclose=o=>{this.connected=!1,this.stopPing(),this.clearPendingAcks();let a=o.reason||(this.intentionallyClosed?"client_disconnect":"connection_closed");this.dispatch("disconnect",a)}})}on(n,e){let t=this.listeners.get(n);t||(t=new Set,this.listeners.set(n,t)),t.add(e)}emit(n,e,t){if(!(!this.ws||this.ws.readyState!==WebSocket.OPEN))if(t){let i=this.nextId++,o=setTimeout(()=>{let a=this.pendingAcks.get(i);a&&(this.pendingAcks.delete(i),a.resolve({ok:!1,error:"Server response timed out."}))},1e4);this.pendingAcks.set(i,{resolve:t,timer:o}),this.ws.send(JSON.stringify({t:"emit",e:n,d:e,id:i}))}else this.ws.send(JSON.stringify({t:"emit",e:n,d:e}))}disconnect(){if(this.intentionallyClosed=!0,this.stopPing(),this.clearPendingAcks(),this.connected=!1,this.ws){try{this.ws.close(1e3,"client_disconnect")}catch{}this.ws=null}}dispatch(n,e){let t=this.listeners.get(n);if(t)for(let i of t)i(e)}startPing(){this.stopPing(),this.pingTimer=setInterval(()=>{this.ws&&this.ws.readyState===WebSocket.OPEN&&this.ws.send("ping")},25e3)}stopPing(){this.pingTimer&&(clearInterval(this.pingTimer),this.pingTimer=null)}clearPendingAcks(){for(let n of this.pendingAcks.values())clearTimeout(n.timer),n.resolve({ok:!1,error:"Disconnected from server."});this.pendingAcks.clear()}};var P=class extends H{constructor(e={}){super();s(this,"options");s(this,"socket",null);s(this,"audio");s(this,"peerManager");s(this,"selfUser",null);s(this,"iceServers",[{urls:["stun:stun.l.google.com:19302","stun:stun1.l.google.com:19302","stun:stun.cloudflare.com:3478"]}]);s(this,"mode","idle");s(this,"activeRoomId",null);s(this,"activeCallId",null);s(this,"remoteCallPeer",null);s(this,"pendingConferenceCallIds",new Set);s(this,"participants",new Map);s(this,"muted",!1);s(this,"deafened",!1);s(this,"manuallyDisconnected",!1);s(this,"reconnectTimer",null);s(this,"reconnectAttempts",0);this.options=e,this.audio=new B(e.audio,{onLocalSpeaking:(t,i)=>{this.emit("localSpeaking",{isSpeaking:t,level:i})},onRemoteSpeaking:(t,i,o)=>{let a=this.participants.get(t);a&&(a.isSpeaking=i,a.speakingLevel=o,this.emit("participantSpeaking",{userId:t,isSpeaking:i,level:o}),this.emitParticipants())}}),this.peerManager=new V({onOffer:(t,i)=>{!this.socket||!this.activeRoomId||this.socket.emit(p.RTC_OFFER,{toUserId:t,roomId:this.activeRoomId,sdp:i})},onAnswer:(t,i)=>{!this.socket||!this.activeRoomId||this.socket.emit(p.RTC_ANSWER,{toUserId:t,roomId:this.activeRoomId,sdp:i})},onIceCandidate:(t,i)=>{!this.socket||!this.activeRoomId||this.socket.emit(p.RTC_ICE_CANDIDATE,{toUserId:t,roomId:this.activeRoomId,candidate:i})},onRemoteStream:(t,i)=>{this.audio.attachRemoteStream(t,i)},onConnectionStateChange:(t,i)=>{let o=this.participants.get(t);o&&(o.connectionState=i,this.emitParticipants())}})}async connectSocket(){if(this.manuallyDisconnected=!1,this.socket?.connected)return;this.socket&&(this.socket.disconnect(),this.socket=null);let e=this.options.serverUrl||window.location.origin;this.socket=new z(e),this.bindSocketEvents(this.socket),await this.socket.connect(),this.reconnectAttempts=0}async reconnectNow(){if(!(this.manuallyDisconnected||this.socket?.connected)&&(this.reconnectTimer&&(clearTimeout(this.reconnectTimer),this.reconnectTimer=null),!(!this.options.authToken&&!this.selfUser)))try{await this.connectSocket(),await this.register(),this.activeRoomId&&this.mode!=="idle"&&this.socket?.emit(p.ROOM_JOIN,{roomId:this.activeRoomId},async e=>{let t=e;if(t?.ok&&t.peers)for(let i of t.peers)this.upsertParticipant(i),await this.peerManager.createOffer(i.userId);this.broadcastAudioState()}),await this.audio.unlockAudio()}catch{this.scheduleReconnect()}}scheduleReconnect(){if(this.manuallyDisconnected||this.reconnectTimer||!this.options.authToken&&!this.selfUser)return;let e=Math.min(15e3,1e3*Math.pow(1.6,this.reconnectAttempts++));this.reconnectTimer=setTimeout(()=>{this.reconnectTimer=null,this.reconnectNow()},e)}async checkPhoneNumber(e){return await this.connectSocket(),new Promise(t=>{this.socket.emit(p.AUTH_CHECK,{phone:e},i=>{t(i??{ok:!1,exists:!1,error:"Request failed."})})})}async signup(e,t,i){await this.connectSocket();let o=await new Promise(a=>{this.socket.emit(p.AUTH_SIGNUP,{phone:e,name:t,passcode:i},c=>{a(c??{ok:!1,error:"Signup failed."})})});return o.ok&&o.token&&(this.options.authToken=o.token),o}async login(e,t){await this.connectSocket();let i=await new Promise(o=>{this.socket.emit(p.AUTH_LOGIN,{phone:e,passcode:t},a=>{o(a??{ok:!1,error:"Login failed."})})});return i.ok&&i.token&&(this.options.authToken=i.token),i}async verifySession(e){await this.connectSocket();let t=await new Promise(i=>{this.socket.emit(p.AUTH_VERIFY,{token:e},o=>{i(o??{ok:!1,error:"Verification failed."})})});return t.ok&&t.token&&(this.options.authToken=t.token),t}async logout(e){this.leave(),this.socket?.connected&&await new Promise(t=>{this.socket.emit(p.AUTH_LOGOUT,{token:e||this.options.authToken||""},()=>t())}),this.options.authToken=void 0,this.selfUser=null}async connect(e){return e&&(this.options.authToken=e),this.socket?.connected&&this.selfUser&&(!e||this.selfUser.authenticated)?this.selfUser:(await this.connectSocket(),this.register())}async register(){if(!this.socket)throw new Error("Not connected to signaling server.");return new Promise((e,t)=>{this.socket.emit(p.REGISTER,{userId:this.options.userId,displayName:this.options.displayName,gameId:this.options.gameId,authToken:this.options.authToken},i=>{let o=i;if(!o?.ok||!o.user){let a=o?.error||"Failed to register.";o?.authInvalid?this.emit("authInvalid",{message:a}):this.emit("error",{message:a}),t(new Error(a));return}this.selfUser=o.user,this.iceServers=this.options.iceServers??o.iceServers??this.iceServers,this.peerManager.setIceServers(this.iceServers),this.emit("connected",{user:o.user,iceServers:this.iceServers}),e(o.user)})})}disconnect(){this.manuallyDisconnected=!0,this.reconnectTimer&&(clearTimeout(this.reconnectTimer),this.reconnectTimer=null),this.leave(),this.socket?.disconnect(),this.socket=null,this.selfUser=null}getCurrentUser(){return this.selfUser}getSession(){return{mode:this.mode,roomId:this.activeRoomId,callId:this.activeCallId,remotePeer:this.remoteCallPeer}}getParticipants(){return Array.from(this.participants.values())}async lookupUser(e){if(!this.socket?.connected)throw new Error("Not connected.");return new Promise(t=>{this.socket.emit(p.USER_LOOKUP,x(e),i=>{t(i??{ok:!1,online:!1})})})}async unlockAudio(){await this.audio.unlockAudio()}async callUser(e){if(!this.socket?.connected)throw new Error("Not connected to server.");this.mode!=="idle"&&this.leave();let t=await this.audio.ensureLocalStream();return this.peerManager.setLocalStream(t),new Promise((i,o)=>{this.socket.emit(p.CALL_INVITE,{targetUserId:x(e)},a=>{let c=a;if(!c?.ok||!c.callId||!c.roomId){let l=c?.error||"Could not start call.";this.audio.stopLocalStream(),this.emit("error",{message:l}),o(new Error(l));return}this.activeCallId=c.callId,this.activeRoomId=c.roomId,this.remoteCallPeer=c.target??null,this.setMode("calling"),this.socket.emit(p.ROOM_JOIN,{roomId:c.roomId},()=>{this.broadcastAudioState()}),i({callId:c.callId,roomId:c.roomId,target:c.target})})})}async addParticipantToCall(e){if(!this.socket?.connected)throw new Error("Not connected to server.");if(!this.activeRoomId||this.mode!=="call"&&this.mode!=="calling")throw new Error("You must be in an active call to add someone.");return new Promise((t,i)=>{this.socket.emit(p.CALL_INVITE,{targetUserId:x(e),roomId:this.activeRoomId,isConference:!0},o=>{let a=o;if(!a?.ok||!a.callId){let c=a?.error||"Could not add user to call.";this.emit("error",{message:c}),i(new Error(c));return}this.pendingConferenceCallIds.add(a.callId),t({callId:a.callId,target:a.target})})})}async acceptIncomingCall(e){if(!this.socket?.connected)throw new Error("Not connected to server.");this.mode!=="idle"&&this.leave();let t=await this.audio.ensureLocalStream();if(this.peerManager.setLocalStream(t),this.activeCallId=e.callId,this.activeRoomId=e.roomId,this.remoteCallPeer=e.from,this.upsertParticipant(e.from),e.existingParticipants)for(let i of e.existingParticipants)i.userId!==this.selfUser?.userId&&this.upsertParticipant(i);this.setMode("call"),this.socket.emit(p.CALL_ACCEPT,{callId:e.callId,roomId:e.roomId}),this.socket.emit(p.ROOM_JOIN,{roomId:e.roomId},async i=>{let o=i;if(o?.ok&&o.peers)for(let a of o.peers)this.upsertParticipant(a),await this.peerManager.createOffer(a.userId);this.broadcastAudioState()})}declineIncomingCall(e){this.socket?.emit(p.CALL_DECLINE,{callId:e})}async joinAcceptedCallRoom(e,t){if(!this.socket?.connected)throw new Error("Not connected to server.");let i=x(e);if(!i)throw new Error("Invalid call room.");this.mode!=="idle"&&this.leave();let o=await this.audio.ensureLocalStream();this.peerManager.setLocalStream(o),this.activeRoomId=i,this.activeCallId=null,this.remoteCallPeer=t??null,t&&this.upsertParticipant(t),this.setMode("call"),await new Promise((a,c)=>{this.socket.emit(p.ROOM_JOIN,{roomId:i},async l=>{let h=l;if(!h?.ok){c(new Error(h?.error||"Could not join call."));return}let f=h.peers??[];for(let C of f)this.upsertParticipant(C),await this.peerManager.createOffer(C.userId);this.broadcastAudioState(),a()})})}async joinRoom(e){if(!this.socket?.connected)throw new Error("Not connected to server.");let t=x(e);if(!t)throw new Error("Room ID cannot be empty.");this.mode!=="idle"&&this.leave();let i=await this.audio.ensureLocalStream();return this.peerManager.setLocalStream(i),new Promise((o,a)=>{this.socket.emit(p.ROOM_JOIN,{roomId:t},async c=>{let l=c;if(!l?.ok||!l.roomId){let f=l?.error||"Failed to join room.";this.audio.stopLocalStream(),this.emit("error",{message:f}),a(new Error(f));return}this.activeRoomId=l.roomId,this.activeCallId=null,this.remoteCallPeer=null,this.setMode("room");let h=l.peers??[];for(let f of h)this.upsertParticipant(f),await this.peerManager.createOffer(f.userId);this.broadcastAudioState(),o(l.roomId)})})}leave(){this.activeCallId&&this.socket?.emit(p.CALL_HANGUP,{callId:this.activeCallId,roomId:this.activeRoomId??void 0}),this.activeRoomId&&this.socket?.emit(p.ROOM_LEAVE,{roomId:this.activeRoomId}),this.pendingConferenceCallIds.clear(),this.peerManager.closeAll(),this.audio.stopAll(),this.participants.clear(),this.activeCallId=null,this.activeRoomId=null,this.remoteCallPeer=null,this.setMode("idle"),this.emitParticipants()}setMuted(e){this.muted=e,this.audio.setMuted(e),this.broadcastAudioState()}isMuted(){return this.muted}setDeafened(e){this.deafened=e,this.audio.setDeafened(e),this.broadcastAudioState()}isDeafened(){return this.deafened}setPeerVolume(e,t){let i=x(e);this.audio.setPeerVolume(i,t);let o=this.participants.get(i);o&&(o.volume=Math.max(0,Math.min(1,t)),this.emitParticipants())}async setAudioOptions(e){let t=await this.audio.setOptions(e);t&&this.peerManager.setLocalStream(t)}async setInputDevice(e){let t=await this.audio.setInputDevice(e);t&&this.peerManager.setLocalStream(t)}async listAudioInputs(){return this.audio.listAudioInputs()}broadcastAudioState(){!this.socket||!this.activeRoomId||this.socket.emit(p.PEER_STATE,{roomId:this.activeRoomId,muted:this.muted,deafened:this.deafened})}setMode(e){this.mode=e,this.emit("sessionChanged",{mode:this.mode,roomId:this.activeRoomId,callId:this.activeCallId,remotePeer:this.remoteCallPeer})}upsertParticipant(e){let t=!this.participants.has(e.userId),i=this.participants.get(e.userId);return this.participants.set(e.userId,{...e,isSpeaking:i?.isSpeaking??!1,speakingLevel:i?.speakingLevel??0,volume:i?.volume??.6,connectionState:i?.connectionState??"connecting"}),this.emitParticipants(),t}removeParticipant(e){let t=this.participants.get(e);this.peerManager.closePeer(e),this.audio.detachRemoteStream(e),this.participants.delete(e),this.emitParticipants(),t&&this.emit("participantLeft",{userId:e,displayName:t.displayName}),this.mode==="call"&&this.participants.size===0&&this.leave()}emitParticipants(){this.emit("participantsChanged",this.getParticipants())}bindSocketEvents(e){e.on("disconnect",t=>{let i=String(t??"connection_closed");this.emit("disconnected",{reason:i}),!this.manuallyDisconnected&&i!=="client_disconnect"&&i!=="replaced_by_new_session"&&this.scheduleReconnect()}),e.on(p.ONLINE_COUNT,t=>{this.emit("onlineCount",t)}),e.on(p.CALL_INCOMING,t=>{let i=t;this.emit("incomingCall",{...i,accept:()=>this.acceptIncomingCall(i),decline:()=>this.declineIncomingCall(i.callId)})}),e.on(p.CALL_ACCEPTED,t=>{let i=t;if(i.isConference){this.pendingConferenceCallIds.delete(i.callId),this.upsertParticipant(i.peer);return}i.callId===this.activeCallId&&(this.activeRoomId=i.roomId,this.remoteCallPeer=i.peer,this.upsertParticipant(i.peer),this.setMode("call"))}),e.on(p.CALL_ENDED,t=>{let i=t;if(this.pendingConferenceCallIds.has(i.callId)){this.pendingConferenceCallIds.delete(i.callId),this.emit("conferenceInviteEnded",i);return}i.callId===this.activeCallId&&(this.emit("callEnded",i),this.activeCallId=null,this.leave())}),e.on(p.ROOM_PEER_JOINED,t=>{let i=t;if(i.roomId!==this.activeRoomId)return;let o=this.upsertParticipant(i.peer);this.mode==="calling"&&(this.remoteCallPeer=i.peer,this.setMode("call")),o&&this.emit("participantJoined",i.peer)}),e.on(p.ROOM_PEER_LEFT,t=>{let i=t;i.roomId===this.activeRoomId&&this.removeParticipant(i.userId)}),e.on(p.PEER_STATE_CHANGED,t=>{let i=t;if(i.roomId!==this.activeRoomId)return;let o=this.participants.get(i.userId);o&&(o.muted=i.muted,o.deafened=i.deafened,this.emitParticipants())}),e.on(p.RTC_OFFER,async t=>{let i=t;i.roomId===this.activeRoomId&&await this.peerManager.handleOffer(i.fromUserId,i.sdp)}),e.on(p.RTC_ANSWER,async t=>{let i=t;i.roomId===this.activeRoomId&&await this.peerManager.handleAnswer(i.fromUserId,i.sdp)}),e.on(p.RTC_ICE_CANDIDATE,async t=>{let i=t;i.roomId===this.activeRoomId&&await this.peerManager.handleIceCandidate(i.fromUserId,i.candidate)})}};var ie="voicecall_embed_user_id";function ue(){try{let r=localStorage.getItem(ie);if(r)return r;let n=W();return localStorage.setItem(ie,n),n}catch{return W()}}function v(r){return r.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}var me=`
  :host {
    all: initial;
    font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #f1f5f9;
    z-index: 2147483640;
    position: fixed;
    pointer-events: none;
  }
  :host([data-pos="bottom-right"]) { right: 16px; bottom: 16px; }
  :host([data-pos="bottom-left"])  { left: 16px; bottom: 16px; }
  :host([data-pos="top-right"])    { right: 16px; top: 16px; }
  :host([data-pos="top-left"])     { left: 16px; top: 16px; }

  * { box-sizing: border-box; }

  .wrap {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 10px;
    pointer-events: none;
  }
  :host([data-pos$="left"]) .wrap { align-items: flex-start; }
  :host([data-pos^="top"]) .wrap { flex-direction: column-reverse; }

  .panel {
    pointer-events: auto;
    width: 300px;
    max-width: calc(100vw - 32px);
    background: rgba(11, 17, 32, 0.96);
    border: 1px solid rgba(51, 65, 85, 0.85);
    border-radius: 18px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.55);
    backdrop-filter: blur(14px);
    overflow: hidden;
    display: none;
    flex-direction: column;
  }
  .panel.open { display: flex; }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 14px;
    border-bottom: 1px solid rgba(30, 41, 59, 0.9);
  }
  .brand { display: flex; align-items: center; gap: 8px; }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: #f59e0b;
  }
  .dot.online { background: #34d399; box-shadow: 0 0 8px #34d399; }
  .title { font-size: 13px; font-weight: 700; color: #fff; }
  .game-tag {
    font-size: 10px;
    color: #94a3b8;
    background: rgba(30, 41, 59, 0.9);
    padding: 2px 6px;
    border-radius: 6px;
    max-width: 100px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .icon-btn {
    border: none;
    background: transparent;
    color: #94a3b8;
    cursor: pointer;
    padding: 4px;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .icon-btn:hover { background: rgba(51, 65, 85, 0.5); color: #fff; }

  .body { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }

  .id-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    background: rgba(2, 6, 23, 0.65);
    border: 1px solid rgba(51, 65, 85, 0.7);
    border-radius: 11px;
    padding: 7px 10px;
  }
  .id-label { font-size: 9px; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
  .id-val { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; font-weight: 700; color: #67e8f9; letter-spacing: 0.06em; }

  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    background: rgba(2, 6, 23, 0.65);
    border-radius: 10px;
    padding: 3px;
  }
  .tab {
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 12px;
    font-weight: 600;
    padding: 6px;
    border-radius: 8px;
    cursor: pointer;
  }
  .tab.active { background: #1e293b; color: #fff; }

  .input {
    width: 100%;
    border-radius: 10px;
    border: 1px solid #334155;
    background: rgba(2, 6, 23, 0.8);
    color: #fff;
    padding: 8px 10px;
    font-size: 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0.05em;
    outline: none;
  }
  .input:focus { border-color: #06b6d4; }

  .btn {
    border: none;
    border-radius: 10px;
    padding: 8px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    transition: filter 0.15s ease, transform 0.1s ease;
  }
  .btn:active { transform: scale(0.97); }
  .btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .btn-primary { background: linear-gradient(90deg, #06b6d4, #4f46e5); color: #fff; width: 100%; }
  .btn-secondary { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; width: 100%; }
  .btn-copy { background: #1e293b; color: #e2e8f0; padding: 5px 8px; font-size: 11px; border-radius: 8px; }
  .btn-accept { background: #10b981; color: #052e16; flex: 1; }
  .btn-danger { background: #e11d48; color: #fff; flex: 1; }

  .row { display: flex; gap: 6px; }
  .error {
    font-size: 11px;
    color: #fda4af;
    background: rgba(244, 63, 94, 0.12);
    border: 1px solid rgba(244, 63, 94, 0.3);
    border-radius: 9px;
    padding: 6px 9px;
  }
  .incoming {
    border-radius: 12px;
    border: 1px solid rgba(16, 185, 129, 0.4);
    background: rgba(16, 185, 129, 0.1);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .incoming-title { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #6ee7b7; font-weight: 700; }
  .incoming-name { font-size: 13px; font-weight: 700; color: #fff; }

  .session-box {
    border-radius: 12px;
    border: 1px solid rgba(99, 102, 241, 0.35);
    background: rgba(15, 23, 42, 0.75);
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .session-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .session-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; font-weight: 700; color: #a5b4fc; }

  .peers { display: flex; flex-direction: column; gap: 6px; max-height: 150px; overflow-y: auto; }
  .peer {
    display: flex;
    flex-direction: column;
    gap: 4px;
    background: rgba(2, 6, 23, 0.55);
    border: 1px solid rgba(51, 65, 85, 0.65);
    border-radius: 9px;
    padding: 6px 8px;
  }
  .peer.speaking { border-color: #34d399; box-shadow: 0 0 12px rgba(52, 211, 153, 0.28); }
  .peer-top { display: flex; align-items: center; justify-content: space-between; font-size: 12px; }
  .peer-name { display: flex; align-items: center; gap: 6px; font-weight: 600; color: #f1f5f9; }
  .speak-dot { width: 7px; height: 7px; border-radius: 999px; background: #475569; }
  .speak-dot.on { background: #34d399; box-shadow: 0 0 6px #34d399; }
  .peer-muted { font-size: 10px; color: #fda4af; }
  .slider { width: 100%; height: 4px; accent-color: #06b6d4; cursor: pointer; }

  .controls {
    display: grid;
    grid-template-columns: 1fr 1fr auto;
    gap: 6px;
    padding: 10px 14px;
    border-top: 1px solid rgba(30, 41, 59, 0.9);
    background: rgba(2, 6, 23, 0.45);
  }
  .ctrl {
    border: 1px solid #334155;
    background: #1e293b;
    color: #e2e8f0;
    border-radius: 10px;
    padding: 7px 9px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }
  .ctrl.active-warn { background: rgba(244, 63, 94, 0.2); border-color: rgba(244, 63, 94, 0.5); color: #fda4af; }
  .ctrl.active-deaf { background: rgba(245, 158, 11, 0.2); border-color: rgba(245, 158, 11, 0.5); color: #fcd34d; }
  .ctrl.leave { background: #e11d48; border-color: #e11d48; color: #fff; }

  .fab {
    pointer-events: auto;
    width: 52px;
    height: 52px;
    border-radius: 999px;
    border: 1px solid rgba(56, 189, 248, 0.4);
    background: linear-gradient(135deg, #0ea5e9, #4f46e5);
    color: #fff;
    box-shadow: 0 10px 28px rgba(14, 165, 233, 0.35);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: relative;
    transition: transform 0.15s ease, box-shadow 0.2s ease;
  }
  .fab:hover { transform: scale(1.05); }
  .fab:active { transform: scale(0.96); }
  .fab.speaking { box-shadow: 0 0 0 5px rgba(52, 211, 153, 0.4), 0 10px 28px rgba(16, 185, 129, 0.45); border-color: #34d399; }
  .fab.ringing { animation: pulse 1s infinite; border-color: #34d399; }

  .badge {
    position: absolute;
    top: -3px;
    right: -3px;
    min-width: 18px;
    height: 18px;
    border-radius: 999px;
    background: #10b981;
    color: #052e16;
    font-size: 10px;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 4px;
    border: 2px solid #090d16;
  }
  .badge.muted { background: #e11d48; color: #fff; }

  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.65); }
    70% { box-shadow: 0 0 0 12px rgba(16, 185, 129, 0); }
    100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
  }
`,he='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>',fe='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',_=null;function ne(r={}){_&&_.destroy();let n=document.createElement("voicecall-widget"),e=r.position??"bottom-right";n.setAttribute("data-pos",e);let t=n.attachShadow({mode:"open"}),i=r.userId||ue(),o=r.gameId||"embedded-game",a=r.displayName||`Player-${i.slice(0,3)}`,c=r.serverUrl||window.location.origin,l=new P({serverUrl:c,userId:i,displayName:a,gameId:o}),h=!!r.defaultOpen,f=r.room?"squad":"call",C=!1,A=null,E="idle",L=null,F=null,j=[],b=null,I=!1,R=!1,N=!1,Y="",T=!1,g=null,M="",O=r.room??"",J=!1,Q=document.createElement("style");Q.textContent=me;let D=document.createElement("div");D.className="wrap";let U=document.createElement("div");U.className="panel";let S=document.createElement("button");S.className="fab",S.setAttribute("aria-label","Toggle VoiceCall"),S.innerHTML=he,D.appendChild(U),D.appendChild(S),t.appendChild(Q),t.appendChild(D),document.body.appendChild(n);let u=()=>{U.classList.toggle("open",h),S.classList.toggle("speaking",E!=="idle"&&T&&!I),S.classList.toggle("ringing",!!b);let m=S.querySelector(".badge");if(m&&m.remove(),E!=="idle"){let d=document.createElement("span");d.className=`badge${I?" muted":""}`,d.textContent=I?"M":String(j.length+1),S.appendChild(d)}let w=t.activeElement,y=w?.id,q=w?.selectionStart??null;if(U.innerHTML=`
      <div class="header">
        <div class="brand">
          <span class="dot ${C?"online":""}"></span>
          <span class="title">VoiceCall</span>
          <span class="game-tag" title="${v(o)}">${v(o)}</span>
        </div>
        <button class="icon-btn" id="vc-close" aria-label="Minimize">${fe}</button>
      </div>
      <div class="body">
        ${A?`
          <div class="id-row">
            <div>
              <div class="id-label">Your ID</div>
              <div class="id-val">${v(A.userId)}</div>
            </div>
            <button class="btn btn-copy" id="vc-copy">${J?"Copied!":"Copy"}</button>
          </div>
        `:'<div style="font-size:12px;color:#94a3b8;">Connecting to voice server\u2026</div>'}

        ${g?`<div class="error">${v(g)}</div>`:""}

        ${b?`
          <div class="incoming">
            <div>
              <div class="incoming-title">Incoming Call</div>
              <div class="incoming-name">${v(b.from.displayName)} (${v(b.from.userId)})</div>
            </div>
            <div class="row">
              <button class="btn btn-danger" id="vc-decline">Decline</button>
              <button class="btn btn-accept" id="vc-accept">Accept</button>
            </div>
          </div>
        `:""}

        ${E==="idle"?`
          <div class="tabs">
            <button class="tab ${f==="call"?"active":""}" id="vc-tab-call">Call ID</button>
            <button class="tab ${f==="squad"?"active":""}" id="vc-tab-squad">Squad</button>
          </div>
          ${f==="call"?`
            <form id="vc-call-form" style="display:flex;flex-direction:column;gap:7px;">
              <input class="input" id="vc-call-input" value="${v(M)}" placeholder="Friend ID (e.g. A7K9-M2P4)" autocomplete="off" />
              <button class="btn btn-primary" type="submit" ${C?"":"disabled"}>Call User</button>
            </form>
          `:`
            <div style="display:flex;flex-direction:column;gap:7px;">
              <button class="btn btn-primary" id="vc-create-room" ${C?"":"disabled"}>+ Create Squad Room</button>
              <form id="vc-room-form" class="row">
                <input class="input" id="vc-room-input" value="${v(O)}" placeholder="SQUAD-XXXX" autocomplete="off" style="flex:1;" />
                <button class="btn btn-secondary" type="submit" style="width:auto;" ${C?"":"disabled"}>Join</button>
              </form>
            </div>
          `}
        `:E==="calling"?`
          <div class="session-box" style="text-align:center;">
            <div style="font-size:13px;font-weight:700;color:#67e8f9;">Calling ${v(x(M))}\u2026</div>
            <div style="font-size:11px;color:#94a3b8;">Waiting for answer</div>
          </div>
        `:`
          <div class="session-box">
            <div class="session-head">
              <span class="session-code">${v(E==="call"&&F?`Call: ${F.displayName}`:L||"")}</span>
              ${L&&E==="room"?'<button class="btn btn-copy" id="vc-copy-room">Copy Code</button>':""}
            </div>
            <div class="peers">
              <div class="peer ${T&&!I?"speaking":""}">
                <div class="peer-top">
                  <span class="peer-name">
                    <span class="speak-dot ${T&&!I?"on":""}"></span>
                    ${v(A?.displayName||"You")} (You)
                  </span>
                  ${I?'<span class="peer-muted">Muted</span>':""}
                </div>
              </div>
              ${j.map(d=>`
                <div class="peer ${d.isSpeaking&&!d.muted?"speaking":""}">
                  <div class="peer-top">
                    <span class="peer-name">
                      <span class="speak-dot ${d.isSpeaking&&!d.muted?"on":""}"></span>
                      ${v(d.displayName)}
                    </span>
                    ${d.muted?'<span class="peer-muted">Muted</span>':`<span class="peer-vol-pct" style="font-size:10px;color:#64748b;">${Math.round(d.volume*100)}%</span>`}
                  </div>
                  <input class="slider" type="range" min="0" max="1" step="0.05" value="${d.volume}" data-peer-vol="${v(d.userId)}" />
                </div>
              `).join("")}
            </div>
          </div>
        `}
      </div>
      ${E!=="idle"?`
        <div class="controls">
          <button class="ctrl ${I?"active-warn":""}" id="vc-mute">${I?"Unmute":"Mute"}</button>
          <button class="ctrl ${R?"active-deaf":""}" id="vc-deaf">${R?"Undeafen":"Deafen"}</button>
          <button class="ctrl leave" id="vc-leave">End</button>
        </div>
      `:""}
    `,t.getElementById("vc-close")?.addEventListener("click",()=>{h=!1,u()}),t.getElementById("vc-copy")?.addEventListener("click",async()=>{A&&(await navigator.clipboard.writeText(A.userId),J=!0,u(),setTimeout(()=>{J=!1,u()},1500))}),t.getElementById("vc-copy-room")?.addEventListener("click",async()=>{L&&await navigator.clipboard.writeText(L)}),t.getElementById("vc-tab-call")?.addEventListener("click",()=>{f="call",u()}),t.getElementById("vc-tab-squad")?.addEventListener("click",()=>{f="squad",u()}),t.getElementById("vc-call-input")?.addEventListener("input",d=>{M=d.target.value.toUpperCase()}),t.getElementById("vc-call-form")?.addEventListener("submit",async d=>{if(d.preventDefault(),!!M.trim()){g=null;try{await l.unlockAudio(),await l.callUser(M)}catch(k){g=k instanceof Error?k.message:"Call failed.",u()}}}),t.getElementById("vc-room-input")?.addEventListener("input",d=>{O=d.target.value.toUpperCase()}),t.getElementById("vc-create-room")?.addEventListener("click",async()=>{g=null;let d=te();O=d;try{await l.unlockAudio(),await l.joinRoom(d)}catch(k){g=k instanceof Error?k.message:"Could not create room.",u()}}),t.getElementById("vc-room-form")?.addEventListener("submit",async d=>{if(d.preventDefault(),!!O.trim()){g=null;try{await l.unlockAudio(),await l.joinRoom(O)}catch(k){g=k instanceof Error?k.message:"Could not join room.",u()}}}),t.getElementById("vc-accept")?.addEventListener("click",async()=>{if(!b)return;let d=b;b=null,await l.unlockAudio(),await d.accept(),u()}),t.getElementById("vc-decline")?.addEventListener("click",()=>{b?.decline(),b=null,u()}),t.getElementById("vc-mute")?.addEventListener("click",()=>{I=!I,l.setMuted(I),u()}),t.getElementById("vc-deaf")?.addEventListener("click",()=>{R=!R,l.setDeafened(R),u()}),t.getElementById("vc-leave")?.addEventListener("click",()=>{l.leave()}),t.querySelectorAll("[data-peer-vol]").forEach(d=>{d.addEventListener("pointerdown",()=>{N=!0}),d.addEventListener("pointerup",()=>{N=!1}),d.addEventListener("pointercancel",()=>{N=!1}),d.addEventListener("input",k=>{let K=k.target,X=K.getAttribute("data-peer-vol"),Z=Number(K.value);X&&l.setPeerVolume(X,Z);let ee=K.parentElement?.querySelector(".peer-vol-pct");ee&&(ee.textContent=`${Math.round(Z*100)}%`)})}),y){let d=t.getElementById(y);if(d&&(d.focus(),q!==null))try{d.setSelectionRange(q,q)}catch{}}};S.addEventListener("click",async()=>{h=!h,await l.unlockAudio().catch(()=>{}),u()}),l.on("connected",({user:m})=>{C=!0,A=m,g=null,u()}),l.on("disconnected",()=>{C=!1,u()}),l.on("sessionChanged",({mode:m,roomId:w,remotePeer:y})=>{E=m,L=w,F=y??null,u()}),l.on("participantsChanged",m=>{j=m;let w=m.map(y=>`${y.userId}:${y.displayName}:${y.muted}:${y.deafened}:${y.isSpeaking}:${y.connectionState}`).join("|");w!==Y&&!N&&(Y=w,u())}),l.on("localSpeaking",({isSpeaking:m})=>{T!==m&&(T=m,u())}),l.on("incomingCall",m=>{b=m,h=!0,u()}),l.on("callEnded",({reason:m})=>{b=null,m==="declined"&&(g="Call was declined."),m==="offline"&&(g="User went offline."),u()}),l.on("error",({message:m})=>{g=m,u()}),u(),l.connect().catch(m=>{g=m instanceof Error?m.message:"Unable to connect.",u()});let $={client:l,open:()=>{h=!0,u()},close:()=>{h=!1,u()},toggle:()=>{h=!h,u()},destroy:()=>{l.disconnect(),n.remove(),_===$&&(_=null)}};return _=$,window.__voiceCallEmbed=$,$}function ge(){let r=document.currentScript;if(!r||!(r.hasAttribute("data-server")||r.hasAttribute("data-game-id")||r.hasAttribute("data-auto-init")))return;let e=()=>{ne({serverUrl:r.getAttribute("data-server")||window.location.origin,gameId:r.getAttribute("data-game-id")||"embedded-game",userId:r.getAttribute("data-user-id")||void 0,displayName:r.getAttribute("data-name")||void 0,room:r.getAttribute("data-room")||void 0,position:r.getAttribute("data-position")||"bottom-right",defaultOpen:r.getAttribute("data-open")==="true"})};document.readyState==="loading"?document.addEventListener("DOMContentLoaded",e,{once:!0}):e()}ge();return de(ve);})();
//# sourceMappingURL=voicecall-embed.js.map
