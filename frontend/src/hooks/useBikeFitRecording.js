import { useState, useRef, useEffect, useCallback } from 'react';
import { detectSupportedCodecs, detectSupportedProfiles, sleep, stopStream } from '../utils/cameraCapabilities';

/* ================================
   HOOK
================================ */
export const useBikeFitRecording = (videoRef, onRecordingComplete) => {
  const [stream, setStream] = useState(null);

  const [availableCameras, setAvailableCameras] = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');

  const [supportedProfiles, setSupportedProfiles] = useState([]);
  const [selectedProfile, setSelectedProfile] = useState(null);
  
  const [supportedCodecs, setSupportedCodecs] = useState([]);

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

  const profileCacheRef = useRef({});
  const detectingRef = useRef(false);
  const latestCameraRef = useRef(selectedCamera);
  latestCameraRef.current = selectedCamera;
  const initRef = useRef(false);

  /* ================================
     INIT (lazy - only on demand)
  ================================= */
  // Only clean up on unmount. The camera is NOT touched until initCamera() is
  // called (e.g. when the Record tab is opened), so the camera light does not
  // turn on for users who only upload/analyze videos.
  useEffect(() => {
    return () => stopCamera();
  }, []);

  const initCamera = useCallback(async () => {
    if (initRef.current) return;
    initRef.current = true;
    try {
      // Detect supported codecs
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
      // First enumerate without permission to see device count
      const devicesBeforePerm = await navigator.mediaDevices.enumerateDevices();
      const camsBeforePerm = devicesBeforePerm.filter(d => d.kind === 'videoinput');
      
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
        // Prefer 4K/BRIO cameras, then external cameras, then built-in
        const preferred = 
          cams.find(c => 
            c.label.toLowerCase().includes('brio') ||
            c.label.toLowerCase().includes('4k')
          ) ||
          cams.find(c => 
            c.label.toLowerCase().includes('usb') ||
            c.label.toLowerCase().includes('external')
          ) ||
          cams[0];
        
        setSelectedCamera(preferred.deviceId);
      }
    } catch (err) {
      console.error('Error checking cameras:', err);
      throw err;
    }
  };

  /* ================================
     PROFILE DETECTION (FIXED)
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

    const track = mediaStream.getVideoTracks()[0];
    const settings = track.getSettings();

    setStream(mediaStream);

    if (videoRef?.current) {
      videoRef.current.srcObject = mediaStream;
      await videoRef.current.play().catch(() => {});
    }
  }, [selectedCamera, selectedProfile]);

  /* ================================
     STOP CAMERA
  ================================= */
  const stopCamera = () => {
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (recordingIntervalRef.current) {
      clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
    if (stream) stopStream(stream);
    setStream(null);
    setIsRecording(false);
  };

  /* ================================
     RECORDING
  ================================= */
  const startRecording = () => {
    if (!stream) return;

    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
    if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);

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
      if (recordingIntervalRef.current) {
        clearInterval(recordingIntervalRef.current);
        recordingIntervalRef.current = null;
      }
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }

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
    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
      countdownIntervalRef.current = null;
    }
    if (recordingIntervalRef.current) {
      clearInterval(recordingIntervalRef.current);
      recordingIntervalRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  /* ================================
     UI HELPERS
  ================================= */
  // Only show resolutions that have at least one working FPS
  const resolutionMap = new Map();
  supportedProfiles.forEach(p => {
    const key = `${p.width}x${p.height}`;
    if (!resolutionMap.has(key)) {
      resolutionMap.set(key, { width: p.width, height: p.height });
    }
  });
  
  const availableResolutions = Array.from(resolutionMap.values())
    .sort((a, b) => (b.width * b.height) - (a.width * a.height))
    .map(r => ({
      value: `${r.width}x${r.height}`,
      label: `${r.width}×${r.height}`
    }));

  // Only show FPS values that actually work for the selected resolution
  const availableFpsValues = selectedProfile
    ? supportedProfiles
        .filter(p =>
          p.width === selectedProfile.width &&
          p.height === selectedProfile.height
        )
        .sort((a, b) => b.fps - a.fps)
        .map(p => ({
          value: p.fps,
          label: `${p.fps} fps`
        }))
    : [];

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
    if (!resolutionStr) return;
    const [width, height] = resolutionStr.split('x').map(Number);
    const profile = supportedProfiles.find(p => p.width === width && p.height === height);
    if (profile) {
      setSelectedProfile(profile);
    }
  };
  
  const setSelectedFps = (fpsStr) => {
    if (!fpsStr || !selectedProfile) return;
    const fps = parseInt(fpsStr);
    const profile = supportedProfiles.find(p => 
      p.width === selectedProfile.width && 
      p.height === selectedProfile.height && 
      p.fps === fps
    );
    if (profile) {
      setSelectedProfile(profile);
    }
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

    startRecording,
    stopRecording,

    isRecording,
    recordingTime,
    recordingDuration,
    setRecordingDuration,

    countdown,
    startDelay,
    setStartDelay,

    availableResolutions,
    availableFpsValues
  };
};