export interface RecorderOptions {
  canvas: HTMLCanvasElement;
  /** Audio node to include in the recording (the engine's bus), if any. */
  audioTap?: { ctx: AudioContext; node: AudioNode } | null;
  fps?: number;
}

/** First container/codec this browser can record, or null when MediaRecorder is unavailable. */
export function pickRecordingMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a', 'video/mp4'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export type RecorderState = 'idle' | 'recording' | 'processing' | 'finished' | 'error';

export class SynesthesiaRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private state: RecorderState = 'idle';
  private outputBlob: Blob | null = null;
  private outputUrl: string | null = null;
  private mimeType = 'video/webm';
  private disconnectTap: (() => void) | null = null;

  /** File extension matching what was recorded. */
  public getExtension(): string {
    return this.mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
  }

  public getState(): RecorderState {
    return this.state;
  }

  public getOutputUrl(): string | null {
    return this.outputUrl;
  }

  public getOutputBlob(): Blob | null {
    return this.outputBlob;
  }

  public startRecording(options: RecorderOptions): boolean {
    if (this.state === 'recording') return false;

    try {
      this.cleanupPrevious();

      const { canvas, audioTap, fps = 60 } = options;
      const canvasStream = canvas.captureStream(fps);
      let combinedStream = canvasStream;
      if (audioTap) {
        const dest = audioTap.ctx.createMediaStreamDestination();
        audioTap.node.connect(dest);
        this.disconnectTap = () => {
          try {
            audioTap.node.disconnect(dest);
          } catch {
            // already disconnected
          }
        };
        combinedStream = new MediaStream([...canvasStream.getVideoTracks(), ...dest.stream.getAudioTracks()]);
      }

      const mimeType = pickRecordingMime();
      if (!mimeType) throw new Error('This browser cannot record video from a canvas.');
      this.mimeType = mimeType;

      this.recordedChunks = [];
      this.mediaRecorder = new MediaRecorder(combinedStream, {
        mimeType,
        videoBitsPerSecond: 4000000,
      });

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this.recordedChunks.push(event.data);
        }
      };

      this.mediaRecorder.onstart = () => {
        this.state = 'recording';
      };

      this.mediaRecorder.onerror = () => {
        this.state = 'error';
      };

      this.mediaRecorder.start(250); // Collect slice every 250ms
      return true;
    } catch (err) {
      console.error('Failed to start recording:', err);
      this.disconnectTap?.();
      this.disconnectTap = null;
      this.state = 'error';
      return false;
    }
  }

  public stopRecording(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder || this.state !== 'recording') {
        reject(new Error('Recorder is not currently recording.'));
        return;
      }

      this.state = 'processing';

      this.mediaRecorder.onstop = () => {
        try {
          this.disconnectTap?.();
          this.disconnectTap = null;
          const blob = new Blob(this.recordedChunks, { type: this.mimeType.split(';')[0] });
          if (blob.size === 0) throw new Error('The recording came out empty.');
          this.outputBlob = blob;
          this.outputUrl = URL.createObjectURL(blob);
          this.state = 'finished';
          resolve(blob);
        } catch (e) {
          this.state = 'error';
          reject(e);
        }
      };

      this.mediaRecorder.stop();
    });
  }

  public downloadRecording(filename = 'sonara_synesthesia_visual.webm'): void {
    if (!this.outputUrl) return;

    const a = document.createElement('a');
    a.href = this.outputUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  public cleanupPrevious(): void {
    if (this.outputUrl) {
      URL.revokeObjectURL(this.outputUrl);
      this.outputUrl = null;
    }
    this.outputBlob = null;
    this.recordedChunks = [];
    this.state = 'idle';
  }
}

