export function roomCapability(host) {
    return { id: 'chat.room', available: host.relay?.scope === 'project' && Boolean(host.relay.destination.trim()) };
}
export function refusal(code) {
    switch (code) {
        case 'room-full': return 'ROOM_FULL';
        case 'denied': return 'DENIED';
        case 'expired': return 'EXPIRED';
        case 'room-not-found': return 'ROOM_NOT_FOUND';
        case 'not-member': return 'NOT_MEMBER';
        default: return 'REFUSED';
    }
}
