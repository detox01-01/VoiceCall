"use strict";var VoiceCallEmbed=(()=>{var B=Object.defineProperty;var oe=Object.getOwnPropertyDescriptor;var ae=Object.getOwnPropertyNames;var re=Object.prototype.hasOwnProperty;var se=(a,i,t)=>i in a?B(a,i,{enumerable:!0,configurable:!0,writable:!0,value:t}):a[i]=t;var ce=(a,i)=>{for(var t in i)B(a,t,{get:i[t],enumerable:!0})},le=(a,i,t,e)=>{if(i&&typeof i=="object"||typeof i=="function")for(let n of ae(i))!re.call(a,n)&&n!==t&&B(a,n,{get:()=>i[n],enumerable:!(e=oe(i,n))||e.enumerable});return a};var de=a=>le(B({},"__esModule",{value:!0}),a);var r=(a,i,t)=>se(a,typeof i!="symbol"?i+"":i,t);var ve={};ce(ve,{VoiceClient:()=>P,init:()=>ne});var u={REGISTER:"register",USER_LOOKUP:"user:lookup",ONLINE_COUNT:"presence:count",CALL_INVITE:"call:invite",CALL_INCOMING:"call:incoming",CALL_ACCEPT:"call:accept",CALL_ACCEPTED:"call:accepted",CALL_DECLINE:"call:decline",CALL_HANGUP:"call:hangup",CALL_ENDED:"call:ended",ROOM_JOIN:"room:join",ROOM_LEAVE:"room:leave",ROOM_PEER_JOINED:"room:peer-joined",ROOM_PEER_LEFT:"room:peer-left",PEER_STATE:"peer:state",PEER_STATE_CHANGED:"peer:state-changed",RTC_OFFER:"rtc:offer",RTC_ANSWER:"rtc:answer",RTC_ICE_CANDIDATE:"rtc:ice-candidate"};function W(){let a="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",i=t=>Array.from({length:t},()=>a[Math.floor(Math.random()*a.length)]).join("");return`${i(4)}-${i(4)}`}function te(){let a="ABCDEFGHJKLMNPQRSTUVWXYZ23456789";return`SQUAD-${Array.from({length:4},()=>a[Math.floor(Math.random()*a.length)]).join("")}`}function k(a){return a.trim().toUpperCase()}var z=class{constructor(){r(this,"listeners",new Map)}on(i,t){let e=this.listeners.get(i);return e||(e=new Set,this.listeners.set(i,e)),e.add(t),()=>this.off(i,t)}off(i,t){this.listeners.get(i)?.delete(t)}emit(i,t){let e=this.listeners.get(i);if(e)for(let n of e)n(t)}removeAllListeners(){this.listeners.clear()}};var H=class{constructor(i={},t={}){r(this,"audioCtx",null);r(this,"localStream",null);r(this,"localAnalyser",null);r(this,"localSource",null);r(this,"localData",null);r(this,"localLastSpeaking",!1);r(this,"remoteEntries",new Map);r(this,"rafId",null);r(this,"muted",!1);r(this,"deafened",!1);r(this,"currentDeviceId");r(this,"audioOptions");r(this,"onLocalSpeaking");r(this,"onRemoteSpeaking");this.audioOptions={echoCancellation:i.echoCancellation??!0,noiseSuppression:i.noiseSuppression??!0,autoGainControl:i.autoGainControl??!0},this.onLocalSpeaking=t.onLocalSpeaking,this.onRemoteSpeaking=t.onRemoteSpeaking}async unlockAudio(){if(!this.audioCtx){let i=window.AudioContext||window.webkitAudioContext;i&&(this.audioCtx=new i)}if(this.audioCtx&&this.audioCtx.state==="suspended")try{await this.audioCtx.resume()}catch{}for(let i of this.remoteEntries.values())i.audioEl.play().catch(()=>{})}async ensureLocalStream(){if(await this.unlockAudio(),this.localStream&&this.localStream.getAudioTracks().some(e=>e.readyState==="live"))return this.localStream;if(!navigator.mediaDevices?.getUserMedia)throw new Error("Microphone access is unavailable. Use HTTPS (e.g. ngrok) on phones or localhost on PC.");let i={audio:{deviceId:this.currentDeviceId?{exact:this.currentDeviceId}:void 0,echoCancellation:this.audioOptions.echoCancellation,noiseSuppression:this.audioOptions.noiseSuppression,autoGainControl:this.audioOptions.autoGainControl},video:!1},t=await navigator.mediaDevices.getUserMedia(i);return this.localStream=t,this.applyMuteState(),this.attachLocalAnalyser(t),this.startMeterLoop(),t}async setOptions(i){this.audioOptions={...this.audioOptions,...i};let t=this.localStream?.getAudioTracks()[0];if(t)try{await t.applyConstraints({echoCancellation:this.audioOptions.echoCancellation,noiseSuppression:this.audioOptions.noiseSuppression,autoGainControl:this.audioOptions.autoGainControl})}catch{}}async setInputDevice(i){return this.currentDeviceId=i,this.localStream?(this.stopLocalStream(),this.ensureLocalStream()):null}async listAudioInputs(){return navigator.mediaDevices?.enumerateDevices?(await navigator.mediaDevices.enumerateDevices()).filter(t=>t.kind==="audioinput"):[]}setMuted(i){this.muted=i,this.applyMuteState(),i&&this.localLastSpeaking&&(this.localLastSpeaking=!1,this.onLocalSpeaking?.(!1,0))}setDeafened(i){this.deafened=i;for(let t of this.remoteEntries.values())t.audioEl.muted=i}setPeerVolume(i,t){let e=Math.max(0,Math.min(1,t)),n=this.remoteEntries.get(i);n&&(n.volume=e,n.audioEl.volume=e)}getPeerVolume(i){return this.remoteEntries.get(i)?.volume??1}attachRemoteStream(i,t){let e=this.remoteEntries.get(i);if(e&&e.stream===t)return;e&&this.detachRemoteStream(i);let n=document.createElement("audio");n.srcObject=t,n.autoplay=!0,n.setAttribute("playsinline","true"),n.volume=1,n.muted=this.deafened,n.play().catch(()=>{});let o={stream:t,audioEl:n,volume:1,lastSpeaking:!1};if(this.audioCtx)try{let s=this.audioCtx.createMediaStreamSource(t),p=this.audioCtx.createAnalyser();p.fftSize=256,p.smoothingTimeConstant=.5,s.connect(p),o.source=s,o.analyser=p,o.data=new Uint8Array(new ArrayBuffer(p.frequencyBinCount))}catch{}this.remoteEntries.set(i,o),this.startMeterLoop()}detachRemoteStream(i){let t=this.remoteEntries.get(i);t&&(t.audioEl.pause(),t.audioEl.srcObject=null,t.source?.disconnect(),this.remoteEntries.delete(i),t.lastSpeaking&&this.onRemoteSpeaking?.(i,!1,0))}stopLocalStream(){if(this.localSource&&(this.localSource.disconnect(),this.localSource=null),this.localAnalyser=null,this.localData=null,this.localStream){for(let i of this.localStream.getTracks())i.stop();this.localStream=null}this.localLastSpeaking&&(this.localLastSpeaking=!1,this.onLocalSpeaking?.(!1,0))}stopAll(){this.stopLocalStream();for(let i of Array.from(this.remoteEntries.keys()))this.detachRemoteStream(i);this.rafId!==null&&(cancelAnimationFrame(this.rafId),this.rafId=null)}getLocalStream(){return this.localStream}applyMuteState(){if(this.localStream)for(let i of this.localStream.getAudioTracks())i.enabled=!this.muted}attachLocalAnalyser(i){if(this.audioCtx)try{this.localSource&&this.localSource.disconnect();let t=this.audioCtx.createMediaStreamSource(i),e=this.audioCtx.createAnalyser();e.fftSize=256,e.smoothingTimeConstant=.5,t.connect(e),this.localSource=t,this.localAnalyser=e,this.localData=new Uint8Array(new ArrayBuffer(e.frequencyBinCount))}catch{}}startMeterLoop(){if(this.rafId!==null)return;let i=()=>{if(this.localAnalyser&&this.localData&&!this.muted){let t=this.measureRms(this.localAnalyser,this.localData),e=t>.045;(e!==this.localLastSpeaking||e)&&(this.localLastSpeaking=e,this.onLocalSpeaking?.(e,t))}for(let[t,e]of this.remoteEntries.entries()){if(!e.analyser||!e.data)continue;let n=this.measureRms(e.analyser,e.data),o=n>.045;(o!==e.lastSpeaking||o)&&(e.lastSpeaking=o,this.onRemoteSpeaking?.(t,o,n))}this.localStream||this.remoteEntries.size>0?this.rafId=requestAnimationFrame(i):this.rafId=null};this.rafId=requestAnimationFrame(i)}measureRms(i,t){i.getByteTimeDomainData(t);let e=0;for(let o=0;o<t.length;o++){let s=(t[o]-128)/128;e+=s*s}let n=Math.sqrt(e/t.length);return Math.min(1,n*2.5)}};var j=class{constructor(i){r(this,"peers",new Map);r(this,"iceServers",[]);r(this,"localStream",null);r(this,"callbacks");this.callbacks=i}setIceServers(i){this.iceServers=i}setLocalStream(i){if(this.localStream=i,!i)return;let t=i.getAudioTracks()[0];if(t)for(let{pc:e}of this.peers.values()){let n=e.getSenders().find(o=>o.track?.kind==="audio");n?n.replaceTrack(t).catch(()=>{}):e.addTrack(t,i)}}async createOffer(i){let t=this.getOrCreate(i),e=await t.pc.createOffer({offerToReceiveAudio:!0,offerToReceiveVideo:!1});await t.pc.setLocalDescription(e),this.callbacks.onOffer(i,e)}async handleOffer(i,t){let e=this.getOrCreate(i);await e.pc.setRemoteDescription(new RTCSessionDescription(t)),await this.flushCandidates(e);let n=await e.pc.createAnswer();await e.pc.setLocalDescription(n),this.callbacks.onAnswer(i,n)}async handleAnswer(i,t){let e=this.peers.get(i);e&&(await e.pc.setRemoteDescription(new RTCSessionDescription(t)),await this.flushCandidates(e))}async handleIceCandidate(i,t){let e=this.getOrCreate(i);if(e.pc.remoteDescription&&e.pc.remoteDescription.type)try{await e.pc.addIceCandidate(new RTCIceCandidate(t))}catch{}else e.pendingCandidates.push(t)}closePeer(i){let t=this.peers.get(i);t&&(t.pc.onicecandidate=null,t.pc.ontrack=null,t.pc.onconnectionstatechange=null,t.pc.close(),this.peers.delete(i))}closeAll(){for(let i of Array.from(this.peers.keys()))this.closePeer(i)}getOrCreate(i){let t=this.peers.get(i);if(t)return t;let e=new RTCPeerConnection({iceServers:this.iceServers}),n={pc:e,pendingCandidates:[]};if(this.localStream)for(let o of this.localStream.getTracks())e.addTrack(o,this.localStream);return e.onicecandidate=o=>{o.candidate&&this.callbacks.onIceCandidate(i,o.candidate.toJSON())},e.ontrack=o=>{let s=o.streams[0]??new MediaStream([o.track]);this.callbacks.onRemoteStream(i,s)},e.onconnectionstatechange=()=>{this.callbacks.onConnectionStateChange(i,e.connectionState)},this.peers.set(i,n),n}async flushCandidates(i){for(;i.pendingCandidates.length>0;){let t=i.pendingCandidates.shift();if(t)try{await i.pc.addIceCandidate(new RTCIceCandidate(t))}catch{}}}};function pe(a){let i=a.trim().replace(/\/+$/,"");if(!i)return`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/ws`;let t;try{t=new URL(i)}catch{return`${window.location.protocol==="https:"?"wss:":"ws:"}//${window.location.host}/ws`}return t.protocol==="http:"&&(t.protocol="ws:"),t.protocol==="https:"&&(t.protocol="wss:"),(t.pathname===""||t.pathname==="/")&&(t.pathname="/ws"),t.toString()}var J=class{constructor(i){r(this,"ws",null);r(this,"listeners",new Map);r(this,"pendingAcks",new Map);r(this,"nextId",1);r(this,"pingTimer",null);r(this,"url");r(this,"intentionallyClosed",!1);r(this,"connected",!1);this.url=pe(i)}connect(){return this.intentionallyClosed=!1,new Promise((i,t)=>{let e=new WebSocket(this.url);this.ws=e;let n=!1;e.onopen=()=>{this.connected=!0,this.startPing(),n=!0,i()},e.onerror=()=>{n||(n=!0,t(new Error(`Unable to connect to WebSocket server at ${this.url}`)))},e.onmessage=o=>{if(typeof o.data!="string"||o.data==="pong")return;let s;try{s=JSON.parse(o.data)}catch{return}if(s.t==="ack"&&typeof s.id=="number"){let p=this.pendingAcks.get(s.id);p&&(clearTimeout(p.timer),this.pendingAcks.delete(s.id),p.resolve(s.d));return}s.t==="event"&&typeof s.e=="string"&&this.dispatch(s.e,s.d)},e.onclose=o=>{this.connected=!1,this.stopPing(),this.clearPendingAcks();let s=o.reason||(this.intentionallyClosed?"client_disconnect":"connection_closed");this.dispatch("disconnect",s)}})}on(i,t){let e=this.listeners.get(i);e||(e=new Set,this.listeners.set(i,e)),e.add(t)}emit(i,t,e){if(!(!this.ws||this.ws.readyState!==WebSocket.OPEN))if(e){let n=this.nextId++,o=setTimeout(()=>{let s=this.pendingAcks.get(n);s&&(this.pendingAcks.delete(n),s.resolve({ok:!1,error:"Server response timed out."}))},1e4);this.pendingAcks.set(n,{resolve:e,timer:o}),this.ws.send(JSON.stringify({t:"emit",e:i,d:t,id:n}))}else this.ws.send(JSON.stringify({t:"emit",e:i,d:t}))}disconnect(){if(this.intentionallyClosed=!0,this.stopPing(),this.clearPendingAcks(),this.connected=!1,this.ws){try{this.ws.close(1e3,"client_disconnect")}catch{}this.ws=null}}dispatch(i,t){let e=this.listeners.get(i);if(e)for(let n of e)n(t)}startPing(){this.stopPing(),this.pingTimer=setInterval(()=>{this.ws&&this.ws.readyState===WebSocket.OPEN&&this.ws.send("ping")},25e3)}stopPing(){this.pingTimer&&(clearInterval(this.pingTimer),this.pingTimer=null)}clearPendingAcks(){for(let i of this.pendingAcks.values())clearTimeout(i.timer),i.resolve({ok:!1,error:"Disconnected from server."});this.pendingAcks.clear()}};var P=class extends z{constructor(t={}){super();r(this,"options");r(this,"socket",null);r(this,"audio");r(this,"peerManager");r(this,"selfUser",null);r(this,"iceServers",[{urls:"stun:stun.l.google.com:19302"}]);r(this,"mode","idle");r(this,"activeRoomId",null);r(this,"activeCallId",null);r(this,"remoteCallPeer",null);r(this,"participants",new Map);r(this,"muted",!1);r(this,"deafened",!1);this.options=t,this.audio=new H(t.audio,{onLocalSpeaking:(e,n)=>{this.emit("localSpeaking",{isSpeaking:e,level:n})},onRemoteSpeaking:(e,n,o)=>{let s=this.participants.get(e);s&&(s.isSpeaking=n,s.speakingLevel=o,this.emit("participantSpeaking",{userId:e,isSpeaking:n,level:o}),this.emitParticipants())}}),this.peerManager=new j({onOffer:(e,n)=>{!this.socket||!this.activeRoomId||this.socket.emit(u.RTC_OFFER,{toUserId:e,roomId:this.activeRoomId,sdp:n})},onAnswer:(e,n)=>{!this.socket||!this.activeRoomId||this.socket.emit(u.RTC_ANSWER,{toUserId:e,roomId:this.activeRoomId,sdp:n})},onIceCandidate:(e,n)=>{!this.socket||!this.activeRoomId||this.socket.emit(u.RTC_ICE_CANDIDATE,{toUserId:e,roomId:this.activeRoomId,candidate:n})},onRemoteStream:(e,n)=>{this.audio.attachRemoteStream(e,n)},onConnectionStateChange:(e,n)=>{let o=this.participants.get(e);o&&(o.connectionState=n,this.emitParticipants())}})}async connect(){if(this.socket?.connected&&this.selfUser)return this.selfUser;let t=this.options.serverUrl||window.location.origin;return this.socket=new J(t),this.bindSocketEvents(this.socket),await this.socket.connect(),this.register()}async register(){if(!this.socket)throw new Error("Not connected to signaling server.");return new Promise((t,e)=>{this.socket.emit(u.REGISTER,{userId:this.options.userId,displayName:this.options.displayName,gameId:this.options.gameId},n=>{let o=n;if(!o?.ok||!o.user){let s=o?.error||"Failed to register user ID.";this.emit("error",{message:s}),e(new Error(s));return}this.selfUser=o.user,this.iceServers=this.options.iceServers??o.iceServers??this.iceServers,this.peerManager.setIceServers(this.iceServers),this.emit("connected",{user:o.user,iceServers:this.iceServers}),t(o.user)})})}disconnect(){this.leave(),this.socket?.disconnect(),this.socket=null,this.selfUser=null}getCurrentUser(){return this.selfUser}getSession(){return{mode:this.mode,roomId:this.activeRoomId,callId:this.activeCallId,remotePeer:this.remoteCallPeer}}getParticipants(){return Array.from(this.participants.values())}async lookupUser(t){if(!this.socket?.connected)throw new Error("Not connected.");return new Promise(e=>{this.socket.emit(u.USER_LOOKUP,k(t),n=>{e(n??{ok:!1,online:!1})})})}async unlockAudio(){await this.audio.unlockAudio()}async callUser(t){if(!this.socket?.connected)throw new Error("Not connected to server.");this.mode!=="idle"&&this.leave();let e=await this.audio.ensureLocalStream();return this.peerManager.setLocalStream(e),new Promise((n,o)=>{this.socket.emit(u.CALL_INVITE,{targetUserId:k(t)},s=>{let p=s;if(!p?.ok||!p.callId||!p.roomId){let l=p?.error||"Could not start call.";this.audio.stopLocalStream(),this.emit("error",{message:l}),o(new Error(l));return}this.activeCallId=p.callId,this.activeRoomId=p.roomId,this.setMode("calling"),n({callId:p.callId,roomId:p.roomId})})})}async acceptIncomingCall(t){if(!this.socket?.connected)throw new Error("Not connected to server.");this.mode!=="idle"&&this.leave();let e=await this.audio.ensureLocalStream();this.peerManager.setLocalStream(e),this.activeCallId=t.callId,this.activeRoomId=t.roomId,this.remoteCallPeer=t.from,this.upsertParticipant(t.from),this.setMode("call"),this.socket.emit(u.CALL_ACCEPT,{callId:t.callId}),this.socket.emit(u.ROOM_JOIN,{roomId:t.roomId},async n=>{let o=n;if(o?.ok&&o.peers)for(let s of o.peers)this.upsertParticipant(s),await this.peerManager.createOffer(s.userId)})}declineIncomingCall(t){this.socket?.emit(u.CALL_DECLINE,{callId:t})}async joinRoom(t){if(!this.socket?.connected)throw new Error("Not connected to server.");let e=k(t);if(!e)throw new Error("Room ID cannot be empty.");this.mode!=="idle"&&this.leave();let n=await this.audio.ensureLocalStream();return this.peerManager.setLocalStream(n),new Promise((o,s)=>{this.socket.emit(u.ROOM_JOIN,{roomId:e},async p=>{let l=p;if(!l?.ok||!l.roomId){let v=l?.error||"Failed to join room.";this.audio.stopLocalStream(),this.emit("error",{message:v}),s(new Error(v));return}this.activeRoomId=l.roomId,this.activeCallId=null,this.remoteCallPeer=null,this.setMode("room");let h=l.peers??[];for(let v of h)this.upsertParticipant(v),await this.peerManager.createOffer(v.userId);this.broadcastAudioState(),o(l.roomId)})})}leave(){this.activeCallId&&this.socket?.emit(u.CALL_HANGUP,{callId:this.activeCallId}),this.activeRoomId&&this.socket?.emit(u.ROOM_LEAVE,{roomId:this.activeRoomId}),this.peerManager.closeAll(),this.audio.stopAll(),this.participants.clear(),this.activeCallId=null,this.activeRoomId=null,this.remoteCallPeer=null,this.setMode("idle"),this.emitParticipants()}setMuted(t){this.muted=t,this.audio.setMuted(t),this.broadcastAudioState()}isMuted(){return this.muted}setDeafened(t){this.deafened=t,this.audio.setDeafened(t),this.broadcastAudioState()}isDeafened(){return this.deafened}setPeerVolume(t,e){let n=k(t);this.audio.setPeerVolume(n,e);let o=this.participants.get(n);o&&(o.volume=Math.max(0,Math.min(1,e)),this.emitParticipants())}async setAudioOptions(t){await this.audio.setOptions(t)}async setInputDevice(t){let e=await this.audio.setInputDevice(t);e&&this.peerManager.setLocalStream(e)}async listAudioInputs(){return this.audio.listAudioInputs()}broadcastAudioState(){!this.socket||!this.activeRoomId||this.socket.emit(u.PEER_STATE,{roomId:this.activeRoomId,muted:this.muted,deafened:this.deafened})}setMode(t){this.mode=t,this.emit("sessionChanged",{mode:this.mode,roomId:this.activeRoomId,callId:this.activeCallId,remotePeer:this.remoteCallPeer})}upsertParticipant(t){let e=this.participants.get(t.userId);this.participants.set(t.userId,{...t,isSpeaking:e?.isSpeaking??!1,speakingLevel:e?.speakingLevel??0,volume:e?.volume??1,connectionState:e?.connectionState??"connecting"}),this.emitParticipants()}removeParticipant(t){this.peerManager.closePeer(t),this.audio.detachRemoteStream(t),this.participants.delete(t),this.emitParticipants()}emitParticipants(){this.emit("participantsChanged",this.getParticipants())}bindSocketEvents(t){t.on("disconnect",e=>{this.emit("disconnected",{reason:String(e??"connection_closed")})}),t.on(u.ONLINE_COUNT,e=>{this.emit("onlineCount",e)}),t.on(u.CALL_INCOMING,e=>{let n=e;this.emit("incomingCall",{...n,accept:()=>this.acceptIncomingCall(n),decline:()=>this.declineIncomingCall(n.callId)})}),t.on(u.CALL_ACCEPTED,async e=>{let n=e;n.callId===this.activeCallId&&(this.activeRoomId=n.roomId,this.remoteCallPeer=n.peer,this.upsertParticipant(n.peer),this.setMode("call"),t.emit(u.ROOM_JOIN,{roomId:n.roomId},async o=>{let s=o;if(s?.ok&&s.peers)for(let p of s.peers)this.upsertParticipant(p),await this.peerManager.createOffer(p.userId)}))}),t.on(u.CALL_ENDED,e=>{let n=e;n.callId===this.activeCallId&&(this.emit("callEnded",n),this.activeCallId=null,this.leave())}),t.on(u.ROOM_PEER_JOINED,e=>{let n=e;n.roomId===this.activeRoomId&&this.upsertParticipant(n.peer)}),t.on(u.ROOM_PEER_LEFT,e=>{let n=e;n.roomId===this.activeRoomId&&this.removeParticipant(n.userId)}),t.on(u.PEER_STATE_CHANGED,e=>{let n=e;if(n.roomId!==this.activeRoomId)return;let o=this.participants.get(n.userId);o&&(o.muted=n.muted,o.deafened=n.deafened,this.emitParticipants())}),t.on(u.RTC_OFFER,async e=>{let n=e;n.roomId===this.activeRoomId&&await this.peerManager.handleOffer(n.fromUserId,n.sdp)}),t.on(u.RTC_ANSWER,async e=>{let n=e;n.roomId===this.activeRoomId&&await this.peerManager.handleAnswer(n.fromUserId,n.sdp)}),t.on(u.RTC_ICE_CANDIDATE,async e=>{let n=e;n.roomId===this.activeRoomId&&await this.peerManager.handleIceCandidate(n.fromUserId,n.candidate)})}};var ie="voicecall_embed_user_id";function ue(){try{let a=localStorage.getItem(ie);if(a)return a;let i=W();return localStorage.setItem(ie,i),i}catch{return W()}}function g(a){return a.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}var me=`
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
`,fe='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>',ge='<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',D=null;function ne(a={}){D&&D.destroy();let i=document.createElement("voicecall-widget"),t=a.position??"bottom-right";i.setAttribute("data-pos",t);let e=i.attachShadow({mode:"open"}),n=a.userId||ue(),o=a.gameId||"embedded-game",s=a.displayName||`Player-${n.slice(0,3)}`,p=a.serverUrl||window.location.origin,l=new P({serverUrl:p,userId:n,displayName:s,gameId:o}),h=!!a.defaultOpen,v=a.room?"squad":"call",w=!1,A=null,S="idle",R=null,K=null,V=[],b=null,I=!1,L=!1,N=!1,Y="",M=!1,f=null,T="",O=a.room??"",F=!1,X=document.createElement("style");X.textContent=me;let _=document.createElement("div");_.className="wrap";let U=document.createElement("div");U.className="panel";let C=document.createElement("button");C.className="fab",C.setAttribute("aria-label","Toggle VoiceCall"),C.innerHTML=fe,_.appendChild(U),_.appendChild(C),e.appendChild(X),e.appendChild(_),document.body.appendChild(i);let d=()=>{U.classList.toggle("open",h),C.classList.toggle("speaking",S!=="idle"&&M&&!I),C.classList.toggle("ringing",!!b);let m=C.querySelector(".badge");if(m&&m.remove(),S!=="idle"){let c=document.createElement("span");c.className=`badge${I?" muted":""}`,c.textContent=I?"M":String(V.length+1),C.appendChild(c)}let E=e.activeElement,y=E?.id,G=E?.selectionStart??null;if(U.innerHTML=`
      <div class="header">
        <div class="brand">
          <span class="dot ${w?"online":""}"></span>
          <span class="title">VoiceCall</span>
          <span class="game-tag" title="${g(o)}">${g(o)}</span>
        </div>
        <button class="icon-btn" id="vc-close" aria-label="Minimize">${ge}</button>
      </div>
      <div class="body">
        ${A?`
          <div class="id-row">
            <div>
              <div class="id-label">Your ID</div>
              <div class="id-val">${g(A.userId)}</div>
            </div>
            <button class="btn btn-copy" id="vc-copy">${F?"Copied!":"Copy"}</button>
          </div>
        `:'<div style="font-size:12px;color:#94a3b8;">Connecting to voice server\u2026</div>'}

        ${f?`<div class="error">${g(f)}</div>`:""}

        ${b?`
          <div class="incoming">
            <div>
              <div class="incoming-title">Incoming Call</div>
              <div class="incoming-name">${g(b.from.displayName)} (${g(b.from.userId)})</div>
            </div>
            <div class="row">
              <button class="btn btn-danger" id="vc-decline">Decline</button>
              <button class="btn btn-accept" id="vc-accept">Accept</button>
            </div>
          </div>
        `:""}

        ${S==="idle"?`
          <div class="tabs">
            <button class="tab ${v==="call"?"active":""}" id="vc-tab-call">Call ID</button>
            <button class="tab ${v==="squad"?"active":""}" id="vc-tab-squad">Squad</button>
          </div>
          ${v==="call"?`
            <form id="vc-call-form" style="display:flex;flex-direction:column;gap:7px;">
              <input class="input" id="vc-call-input" value="${g(T)}" placeholder="Friend ID (e.g. A7K9-M2P4)" autocomplete="off" />
              <button class="btn btn-primary" type="submit" ${w?"":"disabled"}>Call User</button>
            </form>
          `:`
            <div style="display:flex;flex-direction:column;gap:7px;">
              <button class="btn btn-primary" id="vc-create-room" ${w?"":"disabled"}>+ Create Squad Room</button>
              <form id="vc-room-form" class="row">
                <input class="input" id="vc-room-input" value="${g(O)}" placeholder="SQUAD-XXXX" autocomplete="off" style="flex:1;" />
                <button class="btn btn-secondary" type="submit" style="width:auto;" ${w?"":"disabled"}>Join</button>
              </form>
            </div>
          `}
        `:S==="calling"?`
          <div class="session-box" style="text-align:center;">
            <div style="font-size:13px;font-weight:700;color:#67e8f9;">Calling ${g(k(T))}\u2026</div>
            <div style="font-size:11px;color:#94a3b8;">Waiting for answer</div>
          </div>
        `:`
          <div class="session-box">
            <div class="session-head">
              <span class="session-code">${g(S==="call"&&K?`Call: ${K.displayName}`:R||"")}</span>
              ${R&&S==="room"?'<button class="btn btn-copy" id="vc-copy-room">Copy Code</button>':""}
            </div>
            <div class="peers">
              <div class="peer ${M&&!I?"speaking":""}">
                <div class="peer-top">
                  <span class="peer-name">
                    <span class="speak-dot ${M&&!I?"on":""}"></span>
                    ${g(A?.displayName||"You")} (You)
                  </span>
                  ${I?'<span class="peer-muted">Muted</span>':""}
                </div>
              </div>
              ${V.map(c=>`
                <div class="peer ${c.isSpeaking&&!c.muted?"speaking":""}">
                  <div class="peer-top">
                    <span class="peer-name">
                      <span class="speak-dot ${c.isSpeaking&&!c.muted?"on":""}"></span>
                      ${g(c.displayName)}
                    </span>
                    ${c.muted?'<span class="peer-muted">Muted</span>':`<span class="peer-vol-pct" style="font-size:10px;color:#64748b;">${Math.round(c.volume*100)}%</span>`}
                  </div>
                  <input class="slider" type="range" min="0" max="1" step="0.05" value="${c.volume}" data-peer-vol="${g(c.userId)}" />
                </div>
              `).join("")}
            </div>
          </div>
        `}
      </div>
      ${S!=="idle"?`
        <div class="controls">
          <button class="ctrl ${I?"active-warn":""}" id="vc-mute">${I?"Unmute":"Mute"}</button>
          <button class="ctrl ${L?"active-deaf":""}" id="vc-deaf">${L?"Undeafen":"Deafen"}</button>
          <button class="ctrl leave" id="vc-leave">End</button>
        </div>
      `:""}
    `,e.getElementById("vc-close")?.addEventListener("click",()=>{h=!1,d()}),e.getElementById("vc-copy")?.addEventListener("click",async()=>{A&&(await navigator.clipboard.writeText(A.userId),F=!0,d(),setTimeout(()=>{F=!1,d()},1500))}),e.getElementById("vc-copy-room")?.addEventListener("click",async()=>{R&&await navigator.clipboard.writeText(R)}),e.getElementById("vc-tab-call")?.addEventListener("click",()=>{v="call",d()}),e.getElementById("vc-tab-squad")?.addEventListener("click",()=>{v="squad",d()}),e.getElementById("vc-call-input")?.addEventListener("input",c=>{T=c.target.value.toUpperCase()}),e.getElementById("vc-call-form")?.addEventListener("submit",async c=>{if(c.preventDefault(),!!T.trim()){f=null;try{await l.unlockAudio(),await l.callUser(T)}catch(x){f=x instanceof Error?x.message:"Call failed.",d()}}}),e.getElementById("vc-room-input")?.addEventListener("input",c=>{O=c.target.value.toUpperCase()}),e.getElementById("vc-create-room")?.addEventListener("click",async()=>{f=null;let c=te();O=c;try{await l.unlockAudio(),await l.joinRoom(c)}catch(x){f=x instanceof Error?x.message:"Could not create room.",d()}}),e.getElementById("vc-room-form")?.addEventListener("submit",async c=>{if(c.preventDefault(),!!O.trim()){f=null;try{await l.unlockAudio(),await l.joinRoom(O)}catch(x){f=x instanceof Error?x.message:"Could not join room.",d()}}}),e.getElementById("vc-accept")?.addEventListener("click",async()=>{if(!b)return;let c=b;b=null,await l.unlockAudio(),await c.accept(),d()}),e.getElementById("vc-decline")?.addEventListener("click",()=>{b?.decline(),b=null,d()}),e.getElementById("vc-mute")?.addEventListener("click",()=>{I=!I,l.setMuted(I),d()}),e.getElementById("vc-deaf")?.addEventListener("click",()=>{L=!L,l.setDeafened(L),d()}),e.getElementById("vc-leave")?.addEventListener("click",()=>{l.leave()}),e.querySelectorAll("[data-peer-vol]").forEach(c=>{c.addEventListener("pointerdown",()=>{N=!0}),c.addEventListener("pointerup",()=>{N=!1}),c.addEventListener("pointercancel",()=>{N=!1}),c.addEventListener("input",x=>{let q=x.target,Q=q.getAttribute("data-peer-vol"),Z=Number(q.value);Q&&l.setPeerVolume(Q,Z);let ee=q.parentElement?.querySelector(".peer-vol-pct");ee&&(ee.textContent=`${Math.round(Z*100)}%`)})}),y){let c=e.getElementById(y);if(c&&(c.focus(),G!==null))try{c.setSelectionRange(G,G)}catch{}}};C.addEventListener("click",async()=>{h=!h,await l.unlockAudio().catch(()=>{}),d()}),l.on("connected",({user:m})=>{w=!0,A=m,f=null,d()}),l.on("disconnected",()=>{w=!1,d()}),l.on("sessionChanged",({mode:m,roomId:E,remotePeer:y})=>{S=m,R=E,K=y??null,d()}),l.on("participantsChanged",m=>{V=m;let E=m.map(y=>`${y.userId}:${y.displayName}:${y.muted}:${y.deafened}:${y.isSpeaking}:${y.connectionState}`).join("|");E!==Y&&!N&&(Y=E,d())}),l.on("localSpeaking",({isSpeaking:m})=>{M!==m&&(M=m,d())}),l.on("incomingCall",m=>{b=m,h=!0,d()}),l.on("callEnded",({reason:m})=>{b=null,m==="declined"&&(f="Call was declined."),m==="offline"&&(f="User went offline."),d()}),l.on("error",({message:m})=>{f=m,d()}),d(),l.connect().catch(m=>{f=m instanceof Error?m.message:"Unable to connect.",d()});let $={client:l,open:()=>{h=!0,d()},close:()=>{h=!1,d()},toggle:()=>{h=!h,d()},destroy:()=>{l.disconnect(),i.remove(),D===$&&(D=null)}};return D=$,window.__voiceCallEmbed=$,$}function he(){let a=document.currentScript;if(!a||!(a.hasAttribute("data-server")||a.hasAttribute("data-game-id")||a.hasAttribute("data-auto-init")))return;let t=()=>{ne({serverUrl:a.getAttribute("data-server")||window.location.origin,gameId:a.getAttribute("data-game-id")||"embedded-game",userId:a.getAttribute("data-user-id")||void 0,displayName:a.getAttribute("data-name")||void 0,room:a.getAttribute("data-room")||void 0,position:a.getAttribute("data-position")||"bottom-right",defaultOpen:a.getAttribute("data-open")==="true"})};document.readyState==="loading"?document.addEventListener("DOMContentLoaded",t,{once:!0}):t()}he();return de(ve);})();
//# sourceMappingURL=voicecall-embed.js.map
