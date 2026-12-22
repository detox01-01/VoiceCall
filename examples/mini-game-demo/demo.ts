import { VoiceClient } from '@voicecall/sdk';

/**
 * Minimal example showing how a web game (Phaser, Three.js, vanilla JS, etc.)
 * connects to the same VoiceCall server and adds squad + proximity voice.
 */
export async function attachGameVoice(serverUrl: string, roomCode: string, playerName: string) {
  const voice = new VoiceClient({
    serverUrl,
    displayName: playerName,
    gameId: 'mini-game-demo',
  });

  const me = await voice.connect();
  console.log('Voice connected as:', me.userId);

  voice.on('participantSpeaking', ({ userId, isSpeaking }) => {
    console.log(`${userId} speaking:`, isSpeaking);
  });

  voice.on('incomingCall', async ({ from, accept }) => {
    console.log(`Incoming call from ${from.displayName} (${from.userId})`);
    await accept();
  });

  await voice.joinRoom(roomCode);

  return {
    voice,
    setPlayerDistance(peerUserId: string, distance: number, maxDistance = 30) {
      const volume = Math.max(0, 1 - distance / maxDistance);
      voice.setPeerVolume(peerUserId, volume);
    },
  };
}
