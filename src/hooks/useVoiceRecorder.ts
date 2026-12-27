import { useCallback, useEffect, useRef, useState } from 'react';
import { useAudioRecorder, RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import { File } from 'expo-file-system';
import { bytesToBase64 } from '../domain/ai.ts';

export const VOICE_MAX_MS = 60_000;

/** 16kHz 单声道 AAC-LC（m4a，48kbps），符合百度/讯飞短语音识别要求。 */
const RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 48000,
  android: {
    ...RecordingPresets.HIGH_QUALITY.android,
    extension: '.m4a',
    outputFormat: 'mpeg4' as const,
    audioEncoder: 'aac' as const,
  },
};

export type VoiceRecorderStatus = 'idle' | 'recording' | 'denied';

/** 录音 Hook：≤60 秒自动停止，停止后返回 base64（m4a）。 */
export function useVoiceRecorder(onFinished?: (audioBase64: string) => void) {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [status, setStatus] = useState<VoiceRecorderStatus>('idle');
  const [seconds, setSeconds] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const finishedRef = useRef(onFinished);
  finishedRef.current = onFinished;

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(async () => {
    clearTimer();
    if (!recorder.isRecording) {
      setStatus('idle');
      return;
    }
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = recorder.uri;
      if (uri) {
        const file = new File(uri);
        const bytes = await file.bytes();
        if (bytes.length > 0) {
          setSeconds(0);
          setStatus('idle');
          finishedRef.current?.(bytesToBase64(bytes));
          return;
        }
      }
    } catch {
      // 读取或停止失败按空结果处理
    }
    setSeconds(0);
    setStatus('idle');
  }, [clearTimer, recorder]);

  const startRecording = useCallback(async () => {
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setStatus('denied');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setSeconds(0);
      setStatus('recording');
      clearTimer();
      timerRef.current = setInterval(() => {
        setSeconds((prev) => {
          const next = prev + 1;
          if (next >= VOICE_MAX_MS / 1000) {
            void stopRecording();
            return 0;
          }
          return next;
        });
      }, 1000);
    } catch {
      clearTimer();
      setStatus('idle');
    }
  }, [clearTimer, recorder, stopRecording]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  return { status, seconds, startRecording, stopRecording };
}
