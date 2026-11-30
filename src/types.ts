export type Status = 'probing' | 'waiting' | 'recording' | 'finalizing' | 'completed' | 'failed' | 'cancelled';
export type VideoInfo = { width: number; height: number; duration: number; hasAudio: boolean };
export type OutputFormat = { mimeType: string; extension: 'mp4' | 'webm'; label: string };
export type Settings = { fps: 30 | 60; bitrate: number };
export type Result = { storageName: string; name: string; size: number; duration: number; mimeType: string };
export type Job = { id: string; fingerprint: string; file: File; outputName: string; status: Status; info?: VideoInfo; result?: Result; error?: string; progress: number };
export type RecordUpdate = { phase: 'recording' | 'finalizing'; progress: number };

