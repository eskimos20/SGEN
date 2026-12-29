import { useState, useRef, useEffect, useCallback } from 'react';
import { detectSupportedCodecs, detectSupportedProfiles, sleep, stopStream } from '../utils/cameraCapabilities';
import {
  pickPreferredCamera,
  deriveResolutions,
  deriveFpsValues,
  profileForResolution,
  profileForFps
} from '../utils/recordingProfiles';
import { useVideoRecorder } from './useVideoRecorder';

/**
 * Camera side of bike-fit recording: device enumeration (with the
 * permission dance browsers require before labels appear), resolution/fps
 * profile detection per camera, and stream start/stop. The MediaRecorder
 * lifecycle lives in useVideoRecorder; profile derivations in
 * utils/recordingProfiles.
 */
export const useBikeFitRecording = (videoRef, onRecordingComplete) => {
  const [stream, setStream] = useState(null);

  const [availableCameras, setAvailableCameras] = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');

  const [supportedProfiles, setSupportedProfiles] = useState([]);
  const [selectedProfile, setSelectedProfile] = useState(null);

  const [supportedCodecs, setSupportedCodecs] = useState([]);

  const profileCacheRef = useRef({});
  const detectingRef = useRef(false);
  const latestCameraRef = useRef(selectedCamera);
  latestCameraRef.current = selectedCamera;
  const initRef = useRef(false);
  const stopCameraRef = useRef(() => {});

  const recorder = useVideoRecorder(
    stream,
    selectedProfile,
    onRecordingComplete,
    () => stopCameraRef.current()
  );

  /* ================================
     STOP CAMERA
  ================================= */
  const stopCamera = () => {
    recorder.clearTimers();
    if (stream) stopStream(stream);
    setStream(null);
    recorder.setIsRecording(false);
  };
  stopCameraRef.current = stopCamera;

  /* ================================
     INIT (lazy - only on demand)
  ================================= */
  // Only clean up on unmount. The camera is NOT touched until initCamera() is
  // called (e.g. when the Record tab is opened), so the camera light does not
  // turn on for users who only upload/analyze videos.
  useEffect(() => {
    return () => stopCameraRef.current();
  }, []);

  const initCamera = useCallback(async () => {
    if (initRef.current) return;
    initRef.current = true;
    try {
      const codecs = detectSupportedCodecs();
      setSupportedCodecs(codecs);

      await checkCameras();
    } catch (err) {
      initRef.current = false; // allow retry on failure
      console.error(err);
      throw err;
    }
  }, []);

  /* ================================
     CAMERA LIST
  ================================= */
  const checkCameras = async () => {
    try {
      if (!navigator.mediaDevices) {
        throw new Error('Camera access is unavailable over plain HTTP. Please access this page via HTTPS or localhost.');
      }
      // Request permission - this is crucial for getting all cameras
      // Chrome on macOS sometimes needs multiple permission requests to see all cameras
      const permStream = await navigator.mediaDevices.getUserMedia({
        video: true
      });
      stopStream(permStream);

      // Small delay to ensure permission is fully granted
      await sleep(200);

      // Now enumerate again with permission
      let devices = await navigator.mediaDevices.enumerateDevices();
      let cams = devices.filter(d => d.kind === 'videoinput');

      // Chrome on macOS workaround: If we only found 1 camera, try multiple strategies
      if (cams.length === 1) {
        // Strategy 1: Try facingMode 'user' for built-in camera
        try {
          const userStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user' }
          });
          stopStream(userStream);
          await sleep(200);

          devices = await navigator.mediaDevices.enumerateDevices();
          cams = devices.filter(d => d.kind === 'videoinput');
        } catch (err) {
          // facingMode user failed
        }

        // Strategy 2: Try facingMode 'environment' for external camera
        if (cams.length === 1) {
          try {
            const envStream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: 'environment' }
            });
            stopStream(envStream);
            await sleep(200);

            devices = await navigator.mediaDevices.enumerateDevices();
            cams = devices.filter(d => d.kind === 'videoinput');
          } catch (err) {
            // facingMode environment failed
          }
        }

        // Further deviceId probing is redundant: the permission prompt and
        // facingMode attempts above already expose all labeled cameras.
      }

      if (cams.length === 0) {
        console.error('No cameras found!');
        return;
      }

      setAvailableCameras(cams);

      if (!selectedCamera && cams.length > 0) {
        const preferred = pickPreferredCamera(cams);
        setSelectedCamera(preferred.deviceId);
      }
    } catch (err) {
      console.error('Error checking cameras:', err);
      throw err;
    }
  };

  /* ================================
     PROFILE DETECTION
  ================================= */
  useEffect(() => {
    if (!selectedCamera) return;

    const run = async () => {
      const deviceId = latestCameraRef.current;
      if (!deviceId) return;
      if (detectingRef.current) return; // current run will re-check after it finishes
      detectingRef.current = true;

      try {
        setSupportedProfiles([]);
        setSelectedProfile(null);

        const cached = profileCacheRef.current[deviceId];
        if (cached && cached.length > 0) {
          setSupportedProfiles(cached);
          setSelectedProfile(cached[0] || null);
          return;
        }

        const profiles = await detectSupportedProfiles(deviceId);
        if (profiles.length > 0) {
          profileCacheRef.current[deviceId] = profiles;
        }

        // Only apply results if this is still the selected camera
        if (latestCameraRef.current === deviceId) {
          setSupportedProfiles(profiles);
          setSelectedProfile(profiles[0] || null);
        }
      } finally {
        detectingRef.current = false;
        // If the user switched camera while we were detecting, run for the latest one
        if (latestCameraRef.current !== deviceId) {
          run();
        }
      }
    };

    run();
  }, [selectedCamera]);

  /* ================================
     START CAMERA (RUNTIME MODE)
  ================================= */
  const startCamera = useCallback(async () => {
    stopCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Camera access requires a secure context. Please use HTTPS or localhost.');
    }

    const constraints = {
      video: {
        deviceId: selectedCamera ? { exact: selectedCamera } : undefined
      }
    };

    if (selectedProfile) {
      constraints.video.width = { ideal: selectedProfile.width };
      constraints.video.height = { ideal: selectedProfile.height };
      constraints.video.frameRate = { ideal: selectedProfile.fps };
    }

    const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);

    setStream(mediaStream);

    if (videoRef?.current) {
      videoRef.current.srcObject = mediaStream;
      await videoRef.current.play().catch(() => {});
    }
  }, [selectedCamera, selectedProfile]);

  /* ================================
     UI HELPERS — pure derivations
  ================================= */
  const availableResolutions = deriveResolutions(supportedProfiles);
  const availableFpsValues = deriveFpsValues(supportedProfiles, selectedProfile);

  /* ================================
     BACKWARD COMPATIBILITY
  ================================= */
  const selectedResolution = selectedProfile
    ? `${selectedProfile.width}x${selectedProfile.height}`
    : '';

  const selectedFps = selectedProfile
    ? selectedProfile.fps.toString()
    : '';

  const setSelectedResolution = (resolutionStr) => {
    const profile = profileForResolution(supportedProfiles, resolutionStr);
    if (profile) setSelectedProfile(profile);
  };

  const setSelectedFps = (fpsStr) => {
    const profile = profileForFps(supportedProfiles, selectedProfile, fpsStr);
    if (profile) setSelectedProfile(profile);
  };

  const cameraCapabilities = selectedProfile ? {
    resolution: `${selectedProfile.width}x${selectedProfile.height}`,
    fps: selectedProfile.fps,
    maxResolution: supportedProfiles.length > 0
      ? `${supportedProfiles[0].width}x${supportedProfiles[0].height}`
      : 'Unknown',
    maxFps: supportedProfiles.length > 0
      ? supportedProfiles[0].fps
      : 'Unknown'
  } : null;

  /* ================================
     RETURN
  ================================= */
  return {
    stream,

    availableCameras,
    selectedCamera,
    setSelectedCamera,

    supportedProfiles,
    selectedProfile,
    setSelectedProfile,

    // Backward compatibility
    selectedResolution,
    setSelectedResolution,
    selectedFps,
    setSelectedFps,
    cameraCapabilities,
    supportedCodecs,

    initCamera,
    startCamera,
    stopCamera,

    startRecording: recorder.startRecording,
    stopRecording: recorder.stopRecording,

    isRecording: recorder.isRecording,
    recordingTime: recorder.recordingTime,
    recordingDuration: recorder.recordingDuration,
    setRecordingDuration: recorder.setRecordingDuration,

    countdown: recorder.countdown,
    startDelay: recorder.startDelay,
    setStartDelay: recorder.setStartDelay,

    availableResolutions,
    availableFpsValues
  };
};
