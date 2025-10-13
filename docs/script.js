(() => {
  // ====== ELEMENTS ======
  const d = document;
  const box = d.getElementById('canvasBox');
  const canvas = d.getElementById('stage');
  const ctx = canvas.getContext('2d');
  const ph = d.getElementById('ph');
  const pickerFab = d.getElementById('pickerFab');
  const cameraFab = d.getElementById('cameraFab');
  const fileInput = d.getElementById('fileInput');
  const twibbonInput = d.getElementById('twibbonInput');
  const processBtn = d.getElementById('processBtn');
  const mask = d.getElementById('mask');
  const countNum = d.getElementById('countNum');
  const afterBar = d.getElementById('afterBar');
  const dlBtn = d.getElementById('dlBtn');
  const dlJpgBtn = d.getElementById('dlJpgBtn');
  const dlWebpBtn = d.getElementById('dlWebpBtn');
  const shareBtn = d.getElementById('shareBtn');
  const resetAllTop = d.getElementById('resetAllTop');
  const themeToggle = d.getElementById('themeToggle');

  // Camera elements
  const cameraModal = d.getElementById('cameraModal');
  const cameraPreview = d.getElementById('cameraPreview');
  const captureBtn = d.getElementById('captureBtn');
  const switchCameraBtn = d.getElementById('switchCameraBtn');
  const closeCameraBtn = d.getElementById('closeCameraBtn');

  // Photo controls
  const photoControls = d.getElementById('photoControls');
  const brightnessSlider = d.getElementById('brightnessSlider');
  const contrastSlider = d.getElementById('contrastSlider');
  const saturationSlider = d.getElementById('saturationSlider');
  const blurSlider = d.getElementById('blurSlider');

  // Transform controls
  const fitBtn = d.getElementById('fitBtn');
  const centerBtn = d.getElementById('centerBtn');
  const rotateLeftBtn = d.getElementById('rotateLeftBtn');
  const rotateRightBtn = d.getElementById('rotateRightBtn');
  const customTwibbonBtn = d.getElementById('customTwibbonBtn');

  // ====== STATE ======
  let hasImage = false;
  let img = null;
  let gesturesEnabled = true;
  let cameraStream = null;
  let imageRotation = 0;
  let processing = false;
  let currentCamera = 'user'; // 'user' for front camera, 'environment' for back camera

  // Transform state
  let scale = 1, minScale = 0.2, maxScale = 5;
  let tx = 0, ty = 0;

  // Photo filters
  let filters = {
    brightness: 100,
    contrast: 100,
    saturation: 100,
    blur: 0
  };

  // Pointer tracking
  const pointers = new Map();
  let raf = null;
  let dirty = true;

  // Twibbon
  const TWIBBON_DEFAULT_URL = 'twibbon.png';
  let twibbon = null;

  // ====== HELPERS ======
  const DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

  function resizeCanvasToBox(){
    const rect = box.getBoundingClientRect();
    const w = Math.floor(rect.width);
    const h = Math.floor(rect.width);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    canvas.width = Math.round(w * DPR);
    canvas.height = Math.round(h * DPR);
    ctx.setTransform(DPR,0,0,DPR,0,0);
    dirty = true; 
    scheduleDraw();
  }

  function clear(){
    const isDark = document.documentElement.classList.contains('dark');
    ctx.fillStyle = isDark ? '#111827' : '#f3f4f6';
    ctx.fillRect(0, 0, canvas.width/DPR, canvas.height/DPR);
  }

  function draw(){
    if (!dirty) return;
    dirty = false;
    clear();
    
    const W = canvas.width / DPR, H = canvas.height / DPR;
    
    // Draw user image with filters and rotation
    if (hasImage && img){
      ctx.save();
      
      // Apply filters
      const filterStr = `brightness(${filters.brightness}%) contrast(${filters.contrast}%) saturate(${filters.saturation}%) blur(${filters.blur}px)`;
      ctx.filter = filterStr;
      
      // Apply transforms
      ctx.translate(W/2 + tx, H/2 + ty);
      ctx.scale(scale, scale);
      ctx.rotate((imageRotation * Math.PI) / 180);
      ctx.drawImage(img, -img.width/2, -img.height/2);
      
      ctx.restore();
    }
    
    // Draw twibbon overlay
    if (hasImage && twibbon && twibbon.complete && twibbon.naturalWidth) {
      const r = Math.max(W / twibbon.width, H / twibbon.height);
      const twW = twibbon.width * r, twH = twibbon.height * r;
      ctx.drawImage(twibbon, (W - twW)/2, (H - twH)/2, twW, twH);
    }
    
    // Draw grid when no image
    if (!hasImage) {
      ctx.strokeStyle = 'rgba(156, 163, 175, 0.1)';
      const step = 32;
      for (let x = 0; x < W; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y < H; y += step) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
    }
  }

  function scheduleDraw(){ 
    if (!raf){ 
      raf = requestAnimationFrame(()=>{ 
        raf = null; 
        draw(); 
      }); 
    } 
    dirty = true; 
  }

  // ====== ALERT SYSTEM WITH SWEETALERT2 ======
  function showAlert(message, type = 'error') {
    const config = {
      text: message,
      confirmButtonText: 'OK',
      customClass: {
        popup: 'dark:bg-gray-800 dark:text-white',
        confirmButton: 'bg-blue-600 hover:bg-blue-700'
      }
    };

    switch(type) {
      case 'success':
        Swal.fire({
          icon: 'success',
          title: 'Berhasil!',
          ...config
        });
        break;
      case 'error':
        Swal.fire({
          icon: 'error',
          title: 'Error!',
          ...config
        });
        break;
      case 'warning':
        Swal.fire({
          icon: 'warning',
          title: 'Peringatan!',
          ...config
        });
        break;
      default:
        Swal.fire({
          icon: 'info',
          title: 'Info',
          ...config
        });
    }
  }

  // ====== ENHANCED CAMERA INTEGRATION FOR ANDROID ======
  async function startCamera() {
    try {
      // Stop existing stream first
      if (cameraStream) {
        stopCamera();
      }

      // Enhanced constraints for better Android compatibility
      const constraints = {
        video: {
          width: { ideal: 1920, min: 640 },
          height: { ideal: 1080, min: 480 },
          facingMode: currentCamera,
          // Additional Android-specific constraints
          frameRate: { ideal: 30, min: 15 },
          aspectRatio: { ideal: 16/9 }
        },
        audio: false
      };

      // Try with preferred constraints first
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        cameraPreview.srcObject = stream;
        cameraStream = stream;
        cameraModal.classList.remove('hidden');
        cameraModal.classList.add('flex');
        
        // Show switch camera button if multiple cameras available
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(device => device.kind === 'videoinput');
        switchCameraBtn.style.display = videoDevices.length > 1 ? 'block' : 'none';
        
      } catch (err) {
        // Fallback to basic constraints for Android compatibility
        console.warn('Primary camera constraints failed, trying fallback:', err);
        
        const fallbackConstraints = {
          video: {
            facingMode: currentCamera,
            width: { min: 320, ideal: 1280, max: 1920 },
            height: { min: 240, ideal: 720, max: 1080 }
          },
          audio: false
        };
        
        const stream = await navigator.mediaDevices.getUserMedia(fallbackConstraints);
        cameraPreview.srcObject = stream;
        cameraStream = stream;
        cameraModal.classList.remove('hidden');
        cameraModal.classList.add('flex');
      }
      
    } catch (err) {
      console.error('Camera access error:', err);
      let errorMessage = 'Tidak dapat mengakses kamera. ';
      
      if (err.name === 'NotAllowedError') {
        errorMessage += 'Izin kamera ditolak. Silakan izinkan akses kamera di pengaturan browser.';
      } else if (err.name === 'NotFoundError') {
        errorMessage += 'Kamera tidak ditemukan pada perangkat ini.';
      } else if (err.name === 'NotReadableError') {
        errorMessage += 'Kamera sedang digunakan aplikasi lain.';
      } else {
        errorMessage += err.message || 'Error tidak dikenal.';
      }
      
      showAlert(errorMessage, 'error');
    }
  }

  function stopCamera() {
    if (cameraStream) {
      cameraStream.getTracks().forEach(track => {
        track.stop();
      });
      cameraStream = null;
    }
    cameraModal.classList.add('hidden');
    cameraModal.classList.remove('flex');
  }

  function switchCamera() {
    currentCamera = currentCamera === 'user' ? 'environment' : 'user';
    startCamera();
  }

  function capturePhoto() {
    if (!cameraStream) {
      showAlert('Kamera tidak aktif', 'error');
      return;
    }

    const captureCanvas = d.createElement('canvas');
    const captureCtx = captureCanvas.getContext('2d');
    
    // Use video dimensions for better quality
    captureCanvas.width = cameraPreview.videoWidth || 1280;
    captureCanvas.height = cameraPreview.videoHeight || 720;
    
    // Draw the current video frame
    captureCtx.drawImage(cameraPreview, 0, 0, captureCanvas.width, captureCanvas.height);
    
    captureCanvas.toBlob(blob => {
      if (blob) {
        loadUserImageFromBlob(blob);
        stopCamera();
        showAlert('Foto berhasil diambil!', 'success');
      } else {
        showAlert('Gagal mengambil foto', 'error');
      }
    }, 'image/jpeg', 0.95);
  }

  // ====== IMAGE LOADING ======
  function loadUserImage(file){
    if (!file) return;
    const url = URL.createObjectURL(file);
    loadImageFromUrl(url, () => URL.revokeObjectURL(url));
  }

  function loadUserImageFromBlob(blob) {
    const url = URL.createObjectURL(blob);
    loadImageFromUrl(url, () => URL.revokeObjectURL(url));
  }

  function loadImageFromUrl(url, cleanup) {
    const _img = new Image();
    _img.onload = () => {
      img = _img;
      hasImage = true;
      ph.style.display = 'none';
      photoControls.classList.remove('hidden');
      
      // Reset filters and rotation
      filters = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
      imageRotation = 0;
      updateFilterSliders();
      
      fitImageToCanvas();
      scheduleDraw();
      
      processBtn.disabled = false;
      processBtn.textContent = '✨ Buat Twibbon';
      processBtn.className = 'flex-1 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white px-6 py-3 rounded-lg font-semibold transition-all duration-300';
      
      afterBar.classList.remove('show');
      
      if (cleanup) cleanup();
    };
    _img.onerror = () => {
      showAlert('Gagal memuat gambar', 'error');
      if (cleanup) cleanup();
    };
    _img.src = url;
  }

  function loadTwibbonImage(file){
    if (!file) return;
    const url = URL.createObjectURL(file);
    const _tw = new Image();
    _tw.onload = () => {
      // Check transparency
      const tempCanvas = d.createElement('canvas');
      tempCanvas.width = _tw.width;
      tempCanvas.height = _tw.height;
      const tctx = tempCanvas.getContext('2d');
      tctx.drawImage(_tw, 0, 0);
      const imgData = tctx.getImageData(0, 0, _tw.width, _tw.height).data;

      let hasTransparency = false;
      for (let i = 3; i < imgData.length; i += 4) {
        if (imgData[i] < 255) {
          hasTransparency = true;
          break;
        }
      }

      if (!hasTransparency) {
        showAlert('Twibbon harus memiliki area transparan untuk berfungsi dengan baik!', 'warning');
      }

      twibbon = _tw;
      scheduleDraw();
      URL.revokeObjectURL(url);
      showAlert('Twibbon custom berhasil dimuat!', 'success');
    };
    _tw.onerror = () => {
      showAlert('Gagal memuat twibbon', 'error');
      URL.revokeObjectURL(url);
    };
    _tw.src = url;
  }

  // ====== TRANSFORM FUNCTIONS ======
  function fitImageToCanvas() {
    if (!hasImage || !img) return;
    const W = canvas.width / DPR, H = canvas.height / DPR;
    const sr = Math.min(W / img.width, H / img.height) * 0.9;
    scale = sr;
    tx = 0;
    ty = 0;
    scheduleDraw();
  }

  function centerImage() {
    tx = 0;
    ty = 0;
    scheduleDraw();
  }

  function rotateImage(degrees) {
    imageRotation = (imageRotation + degrees) % 360;
    scheduleDraw();
  }

  // ====== FILTER FUNCTIONS ======
  function updateFilterSliders() {
    brightnessSlider.value = filters.brightness;
    contrastSlider.value = filters.contrast;
    saturationSlider.value = filters.saturation;
    blurSlider.value = filters.blur;
  }

  // ====== DOWNLOAD FUNCTIONS ======
  function downloadImage(format = 'png', quality = 0.9) {
    const link = d.createElement('a');
    link.download = `twibbon.${format}`;
    
    if (format === 'png') {
      link.href = canvas.toDataURL('image/png');
    } else if (format === 'jpg') {
      link.href = canvas.toDataURL('image/jpeg', quality);
    } else if (format === 'webp') {
      link.href = canvas.toDataURL('image/webp', quality);
    }
    
    link.click();
  }

  // ====== GESTURES ======
  canvas.style.touchAction = 'none';
  let last = {x:0, y:0};
  let pinch = null;

  function getCenter(){
    const pts = Array.from(pointers.values());
    const c = {x:0, y:0};
    for(const p of pts){ c.x += p.x; c.y += p.y; }
    c.x /= pts.length; c.y /= pts.length;
    return c;
  }

  function distance(a,b){ 
    const dx=a.x-b.x, dy=a.y-b.y; 
    return Math.hypot(dx,dy); 
  }

  // ====== EVENT LISTENERS ======
  
  // Camera controls
  cameraFab.addEventListener('click', startCamera);
  captureBtn.addEventListener('click', capturePhoto);
  switchCameraBtn.addEventListener('click', switchCamera);
  closeCameraBtn.addEventListener('click', stopCamera);

  // Photo filter controls
  brightnessSlider.addEventListener('input', (e) => {
    filters.brightness = e.target.value;
    scheduleDraw();
  });

  contrastSlider.addEventListener('input', (e) => {
    filters.contrast = e.target.value;
    scheduleDraw();
  });

  saturationSlider.addEventListener('input', (e) => {
    filters.saturation = e.target.value;
    scheduleDraw();
  });

  blurSlider.addEventListener('input', (e) => {
    filters.blur = e.target.value;
    scheduleDraw();
  });

  // Transform controls
  fitBtn.addEventListener('click', fitImageToCanvas);
  centerBtn.addEventListener('click', centerImage);
  rotateLeftBtn.addEventListener('click', () => rotateImage(-90));
  rotateRightBtn.addEventListener('click', () => rotateImage(90));

  // File inputs
  pickerFab.addEventListener('click', (e) => {
    e.stopPropagation();
    fileInput.click();
  });

  fileInput.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) loadUserImage(f);
    fileInput.value = '';
  });

  customTwibbonBtn.addEventListener('click', () => twibbonInput.click());
  
  twibbonInput.addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) loadTwibbonImage(f);
    twibbonInput.value = '';
  });

  // Download controls
  dlBtn.addEventListener('click', () => downloadImage('png'));
  dlJpgBtn.addEventListener('click', () => downloadImage('jpg'));
  dlWebpBtn.addEventListener('click', () => downloadImage('webp'));

  shareBtn.addEventListener('click', () => {
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'twibbon.png', {type:'image/png'});
      if (navigator.canShare && navigator.canShare({ files:[file] }) && navigator.share){
        try{ 
          await navigator.share({ files:[file], title:'Twibbon', text:'Hasil twibbon saya' }); 
        } catch(e){
          // User cancelled or share failed
        }
      } else {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        setTimeout(()=>URL.revokeObjectURL(url), 15000);
      }
    });
  });

  // Twibbon presets (simplified to only default)
  d.querySelectorAll('.twibbonPreset').forEach(btn => {
    btn.addEventListener('click', () => {
      const twibbonUrl = btn.dataset.twibbon;
      const _tw = new Image();
      _tw.onload = () => {
        twibbon = _tw;
        scheduleDraw();
        showAlert('Twibbon default berhasil dimuat!', 'success');
      };
      _tw.onerror = () => {
        showAlert('Gagal memuat twibbon default', 'error');
      };
      _tw.src = twibbonUrl;
    });
  });

  // Theme toggle
  themeToggle.addEventListener('click', () => {
    const isDark = document.documentElement.classList.contains('dark');
    if (isDark) {
      document.documentElement.classList.remove('dark');
      themeToggle.textContent = '☀️';
      localStorage.setItem('theme', 'light');
    } else {
      document.documentElement.classList.add('dark');
      themeToggle.textContent = '🌙';
      localStorage.setItem('theme', 'dark');
    }
    scheduleDraw();
  });

  // Drag and drop
  box.addEventListener('click', (e) => { 
    if (!hasImage && e.target === box) fileInput.click(); 
  });

  ['dragenter','dragover'].forEach(ev=>{
    box.addEventListener(ev, (e)=>{ 
      e.preventDefault(); 
      e.stopPropagation(); 
      box.querySelector('.dropOverlay').classList.remove('hidden');
      box.querySelector('.dropOverlay').classList.add('flex');
    });
  });

  ['dragleave','drop'].forEach(ev=>{
    box.addEventListener(ev, (e)=>{ 
      e.preventDefault(); 
      e.stopPropagation(); 
      box.querySelector('.dropOverlay').classList.add('hidden');
      box.querySelector('.dropOverlay').classList.remove('flex');
    });
  });

  box.addEventListener('drop', (e)=>{
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) loadUserImage(f);
  });

  // Gesture events
  canvas.addEventListener('pointerdown', (e)=>{
    if (!hasImage || !gesturesEnabled) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, {x:e.offsetX, y:e.offsetY});
    if (pointers.size === 1){ last = {x:e.offsetX, y:e.offsetY}; }
    if (pointers.size === 2){
      const [p1,p2] = Array.from(pointers.values());
      pinch = { startDist: distance(p1,p2), startScale: scale, startTx: tx, startTy: ty };
    }
  });

  canvas.addEventListener('pointermove', (e)=>{
    if (!hasImage || !gesturesEnabled || !pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, {x:e.offsetX, y:e.offsetY});
    if (pointers.size === 1){
      const p = pointers.get(e.pointerId);
      const dx = p.x - last.x; 
      const dy = p.y - last.y;
      last = {x:p.x, y:p.y};
      tx += dx; 
      ty += dy; 
      scheduleDraw();
    } else if (pointers.size === 2){
      const [p1,p2] = Array.from(pointers.values());
      const dist = distance(p1,p2);
      if (pinch){
        const scaleRaw = pinch.startScale * (dist / Math.max(10, pinch.startDist));
        const newScale = Math.min(maxScale, Math.max(minScale, scaleRaw));
        const center = getCenter();
        const W = canvas.clientWidth, H = canvas.clientHeight;
        const cx = center.x - W/2, cy = center.y - H/2;
        tx = pinch.startTx + cx * (1) - cx * (newScale / pinch.startScale);
        ty = pinch.startTy + cy * (1) - cy * (newScale / pinch.startScale);
        scale = newScale; 
        scheduleDraw();
      }
    }
  });

  function endPointer(e){ 
    if (pointers.has(e.pointerId)) pointers.delete(e.pointerId); 
    if (pointers.size < 2) pinch = null; 
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', endPointer);

  // Processing with SweetAlert2
  processBtn.addEventListener('click', async ()=>{
    if (!hasImage || processing) return;
    
    // Show processing alert
    Swal.fire({
      title: 'Memproses Twibbon',
      text: 'Sedang memproses gambar Anda...',
      allowOutsideClick: false,
      didOpen: () => {
        Swal.showLoading();
      }
    });
    
    processing = true;
    processBtn.disabled = true;
    processBtn.textContent = 'Memproses...';
    processBtn.className = 'flex-1 bg-yellow-600 text-white px-6 py-3 rounded-lg font-semibold opacity-75';
    
    gesturesEnabled = false;
    mask.classList.remove('hidden');
    mask.classList.add('flex');

    const PROCESS_SECONDS = 3;
    let sec = PROCESS_SECONDS;
    countNum.textContent = sec;
    
    const tick = () => new Promise(r=>setTimeout(r,1000));
    while(sec > 0){ 
      await tick(); 
      sec--; 
      countNum.textContent = sec; 
    }

    countNum.textContent = '0';
    mask.classList.add('hidden');
    mask.classList.remove('flex');
    afterBar.classList.remove('hidden');
    afterBar.classList.add('show');

    processing = false;
    processBtn.textContent = 'Selesai ✓';
    processBtn.className = 'flex-1 bg-green-600 text-white px-6 py-3 rounded-lg font-semibold';
    processBtn.disabled = true;
    gesturesEnabled = true;

    // Close loading and show success
    Swal.close();
    Swal.fire({
      icon: 'success',
      title: 'Twibbon Selesai!',
      text: 'Twibbon Anda berhasil dibuat dan siap untuk diunduh.',
      confirmButtonText: 'OK'
    });
  });

  // Reset with confirmation
  function resetAll(){
    Swal.fire({
      title: 'Reset Semua?',
      text: 'Apakah Anda yakin ingin menghapus semua perubahan?',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Ya, Reset',
      cancelButtonText: 'Batal',
      confirmButtonColor: '#ef4444'
    }).then((result) => {
      if (result.isConfirmed) {
        // Perform reset
        hasImage = false; 
        img = null;
        imageRotation = 0;
        filters = { brightness: 100, contrast: 100, saturation: 100, blur: 0 };
        
        // Reset twibbon to default
        const defaultTw = new Image();
        defaultTw.onload = () => { 
          twibbon = defaultTw; 
          scheduleDraw(); 
        };
        defaultTw.src = TWIBBON_DEFAULT_URL;
        
        ph.style.display = '';
        photoControls.classList.add('hidden');
        afterBar.classList.remove('show');
        afterBar.classList.add('hidden');
        
        processBtn.textContent = '✨ Buat Twibbon';
        processBtn.className = 'flex-1 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white px-6 py-3 rounded-lg font-semibold transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed';
        processBtn.disabled = true;
        
        scale = 1; 
        tx = 0; 
        ty = 0; 
        pointers.clear();
        gesturesEnabled = true;
        updateFilterSliders();

        Swal.fire({
          icon: 'success',
          title: 'Reset Berhasil!',
          text: 'Semua perubahan telah dihapus.',
          timer: 2000,
          showConfirmButton: false
        });
      }
    });
  }

  resetAllTop.addEventListener('click', resetAll);

  window.addEventListener('resize', resizeCanvasToBox);

  // ====== INIT ======
  // Load default twibbon
  (function preloadTwibbon(){
    const im = new Image();
    im.onload = ()=>{ 
      twibbon = im; 
      scheduleDraw(); 
    };
    im.src = TWIBBON_DEFAULT_URL;
  })();

  // Set theme
  const savedTheme = localStorage.getItem('theme') || 'dark';
  if (savedTheme === 'light') {
    document.documentElement.classList.remove('dark');
    themeToggle.textContent = '☀️';
  }

  resizeCanvasToBox();
  scheduleDraw();
})();
