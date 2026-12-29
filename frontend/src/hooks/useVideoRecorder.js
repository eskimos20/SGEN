import { useState, useRef } from 'react';

/**
 * MediaRecorder lifecycle for a camera stream: countdown delay, timed
 * recording, chunk collection and the final blob hand-off. Owns its timer
 * refs so the caller never touches intervals.
 */
export const useVideoRecorder = (stream, selectedProfile, onRecordingComplete, stopCamera) => {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [recordingDuration, setRecordingDuration] = useState(30);
  const [startDelay, setStartDelay] = useState(5);
  const [countdown, setCountdown] = useState(0);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const countdownIntervalRef = useRef(null);
  const recordingIntervalRef = useRef(null);
  const recordingStartRef = useRef(0);

  const clearTimers = () => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (recordingIntervalRef.current) {
      clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
  };

  const startRecording = () => {
    if (!stream) return;

    clearTimers();
    setCountdown(startDelay);
    setRecordingTime(0);
    setIsRecording(true);

    countdownIntervalRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(countdownIntervalRef.current);
          countdownIntervalRef.current = null;
          startActualRecording();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const startActualRecording = () => {
    chunksRef.current = [];

    const recorder = new MediaRecorder(stream, {
      mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm'
    });

    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = e => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };

    recorder.onstop = () => {
      clearTimers();

      const blob = new Blob(chunksRef.current, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);

      stopCamera();
      setIsRecording(false);

      const recordedDuration = (Date.now() - recordingStartRef.current) / 1000;
      onRecordingComplete?.(url, selectedProfile?.fps, recordedDuration);
    };

    recorder.start(100);

    const start = Date.now();
    recordingStartRef.current = start;

    recordingIntervalRef.current = setInterval(() => {
      const sec = Math.floor((Date.now() - start) / 1000);
      setRecordingTime(sec);

      if (sec >= recordingDuration) {
        clearInterval(recordingIntervalRef.current);
        recordingIntervalRef.current = null;
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }
    }, 1000);
  };

  const stopRecording = () => {
    clearTimers();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  return {
    startRecording,
    stopRecording,
    clearTimers,
    isRecording,
    setIsRecording,
    recordingTime,
    recordingDuration,
    setRecordingDuration,
    countdown,
    startDelay,
    setStartDelay
  };
};
