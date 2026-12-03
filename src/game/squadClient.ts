import { SquadMember, SquadPingEvent } from './types';

export interface SquadClientCallbacks {
  onRosterChange: (members: SquadMember[], roomCode: string) => void;
  onMemberUpdate: (member: SquadMember) => void;
  onPing: (ping: SquadPingEvent) => void;
  onConnectionChange: (connected: boolean) => void;
}

export class SquadSocketClient {
  private ws: WebSocket | null = null;
  private roomCode = '';
  private playerId = '';
  private playerName = 'Driver';
  private playerColor = '#1d4ed8';
  private callbacks: SquadClientCallbacks;
  private reconnectTimer: number | null = null;
  private intentionallyClosed = false;
  private lastSentAt = 0;

  constructor(callbacks: SquadClientCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(roomCode: string, playerId: string, name: string, color: string) {
    this.roomCode = roomCode;
    this.playerId = playerId;
    this.playerName = name;
    this.playerColor = color;
    this.intentionallyClosed = false;
    this.openSocket();
  }

  public updateIdentity(name: string, color: string) {
    this.playerName = name;
    this.playerColor = color;
  }

  private openSocket() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onConnectionChange(true);
      ws.send(
        JSON.stringify({
          type: 'squad:join',
          roomCode: this.roomCode,
          playerId: this.playerId,
          name: this.playerName,
          color: this.playerColor,
          mode: 'car',
          x: 0,
          y: 0,
          z: 18,
          rotY: Math.PI,
          speed: 0,
          headlights: false,
          horrorMode: false,
          region: 'Assam & North-East',
        })
      );
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'squad:init' || msg.type === 'squad:member_joined' || msg.type === 'squad:member_left') {
          if (Array.isArray(msg.members)) {
            this.callbacks.onRosterChange(msg.members, msg.roomCode || this.roomCode);
          }
        } else if (msg.type === 'squad:member_update' && msg.member) {
          this.callbacks.onMemberUpdate(msg.member);
        } else if (msg.type === 'squad:ping') {
          this.callbacks.onPing({
            playerId: msg.playerId,
            name: msg.name,
            x: msg.x,
            z: msg.z,
            region: msg.region,
            timestamp: Date.now(),
          });
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.callbacks.onConnectionChange(false);
      if (!this.intentionallyClosed) {
        if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), 2000);
      }
    };

    ws.onerror = () => {
      // Handled by onclose
    };
  }

  public sendState(state: {
    mode: 'car' | 'foot';
    x: number;
    y: number;
    z: number;
    rotY: number;
    speed: number;
    headlights: boolean;
    horrorMode: boolean;
    region: string;
  }) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - this.lastSentAt < 65) return; // ~15Hz smooth sync without flooding
    this.lastSentAt = now;

    this.ws.send(
      JSON.stringify({
        type: 'squad:update',
        name: this.playerName,
        color: this.playerColor,
        ...state,
      })
    );
  }

  public sendPing(x: number, z: number, region: string) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(
      JSON.stringify({
        type: 'squad:ping',
        name: this.playerName,
        x,
        z,
        region,
      })
    );
  }

  public dispose() {
    this.intentionallyClosed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}
