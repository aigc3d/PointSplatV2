function addLoadingOverlay(host, label = 'Loading') {
  const overlay = document.createElement('div');
  overlay.className = 'loading-overlay';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.textContent = label;
  host.appendChild(overlay);
  host.classList.add('loading-unit', 'is-loading');
  return overlay;
}

function waitForImage(image) {
  if (image.complete && image.naturalWidth > 0) return Promise.resolve();
  return new Promise((resolve) => image.addEventListener('load', resolve, { once: true }));
}

function gateMethodImages() {
  const method = document.querySelector('.method-animation');
  if (!method) return;
  const overlay = addLoadingOverlay(method);
  const images = [...method.querySelectorAll('img')];
  Promise.all(images.map(waitForImage)).then(() => {
    method.classList.remove('is-loading');
    overlay.hidden = true;
    overlay.remove();
  });
}

function waitForVideo(video) {
  video.preload = 'auto';
  if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return Promise.resolve();
  return new Promise((resolve) => video.addEventListener('canplaythrough', resolve, { once: true }));
}

function gateVideoUnit(hosts, videos) {
  const overlays = hosts.map((host) => addLoadingOverlay(host));
  Promise.all(videos.map(waitForVideo)).then(() => {
    hosts.forEach((host, index) => {
      host.classList.remove('is-loading');
      overlays[index].hidden = true;
      overlays[index].remove();
    });
  });
}

function setupVideoLoading() {
  for (const group of document.querySelectorAll('[data-comparison-group]')) {
    const grids = [...group.querySelectorAll('.comparison-grid')];
    for (const grid of grids) {
      const figures = [...grid.querySelectorAll(':scope > figure')];
      let units;
      if (figures.length === 6) units = [[figures[0], figures[3]], [figures[1], figures[4]], [figures[2], figures[5]]];
      else if (figures.length === 3) units = [figures];
      else units = figures.map((figure) => [figure]);
      units.forEach((hosts) => gateVideoUnit(hosts, hosts.flatMap((host) => [...host.querySelectorAll('video')] )));
    }
    group.querySelectorAll('.n3dv-scene-pair').forEach((pair) => gateVideoUnit([pair], [...pair.querySelectorAll('video')]));
    group.querySelectorAll('.free-view-grid > figure').forEach((figure) => gateVideoUnit([figure], [...figure.querySelectorAll('video')]));
  }
}

gateMethodImages();
setupVideoLoading();

/*
const viewerFrame = document.querySelector('[data-viewer-assets]');

if (viewerFrame) {
  const assetUrls = viewerFrame.dataset.viewerAssets
    .split(',')
    .map((asset) => asset.trim())
    .filter(Boolean)
    .map((asset) => new URL(asset, window.location.href).href);
  const viewerUrl = new URL('https://viewer.4dv.ai/');
  if (assetUrls.length) {
    viewerUrl.searchParams.set('content', assetUrls.join(','));
    viewerUrl.searchParams.set('test_auto_play_first', '1');
    viewerFrame.src = viewerUrl.href;
  }
}
*/

const comparisonObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) loadComparisonVideo(entry.target);
  }
}, { rootMargin: '200px' });

function loadComparisonVideo(video) {
  const source = video.querySelector('source[data-src]:not([src])');
  if (!source) return;
  source.src = source.dataset.src;
  comparisonObserver.unobserve(video);
  video.load();
}

for (const video of document.querySelectorAll('video')) {
  const source = video.querySelector('source');
  if (!source) continue;
  if (source.dataset.src) comparisonObserver.observe(video);

  const fallback = document.createElement('div');
  fallback.hidden = true;
  fallback.setAttribute('role', 'status');
  const link = document.createElement('a');
  link.href = source.dataset.src || source.src;
  link.textContent = 'Open MP4';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry video';
  fallback.append('Video could not load. ', link, ' ', retry);
  video.insertAdjacentElement('afterend', fallback);
  const showFallback = () => { fallback.hidden = false; };
  video.addEventListener('error', showFallback);
  source.addEventListener('error', showFallback);
  video.addEventListener('loadedmetadata', () => { fallback.hidden = true; });
  retry.addEventListener('click', () => {
    video.load();
    video.play().catch(showFallback);
  });
}

for (const group of document.querySelectorAll('[data-comparison-group]')) {
  const videos = [...group.querySelectorAll('[data-comparison]')];
  const control = group.querySelector('[data-comparison-control]');
  let synchronizing = false;

  function setControlState(playing) {
    if (!control) return;
    control.textContent = playing ? 'Pause all' : 'Play all';
    control.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} all comparison videos`);
  }

  function setSharedTime(source) {
    for (const peer of videos) {
      if (peer !== source && Math.abs(peer.currentTime - source.currentTime) > 0.05) {
        peer.currentTime = source.currentTime;
      }
    }
  }

  function playAll(source = videos[0]) {
    if (!source) return;
    synchronizing = true;
    for (const video of videos) loadComparisonVideo(video);
    setSharedTime(source);
    for (const video of videos) video.play().catch(() => {});
    synchronizing = false;
    setControlState(true);
  }

  function pauseAll() {
    synchronizing = true;
    for (const video of videos) video.pause();
    synchronizing = false;
    setControlState(false);
  }

  for (const video of videos) {
    video.addEventListener('play', () => {
      if (!synchronizing) playAll(video);
    });

    video.addEventListener('pause', () => {
      if (!synchronizing && !video.ended) pauseAll();
    });

    video.addEventListener('seeking', () => {
      if (!synchronizing) setSharedTime(video);
    });

    video.addEventListener('timeupdate', () => {
      if (!synchronizing) setSharedTime(video);
    });
  }

  control?.addEventListener('click', () => {
    if (videos.some((video) => !video.paused)) pauseAll();
    else playAll();
  });
}

for (const comparisonGrid of document.querySelectorAll('.comparison-grid')) {
  const stages = [...comparisonGrid.querySelectorAll('[data-comparison-hover-zoom]')]
    .map((stage) => ({
      stage,
      video: stage.querySelector('[data-comparison]'),
      lens: stage.querySelector('.comparison-lens'),
      canvas: stage.querySelector('canvas'),
      context: stage.querySelector('canvas')?.getContext('2d'),
    }))
    .filter((item) => item.video && item.lens && item.canvas && item.context);
  if (!stages.length) continue;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) continue;

  const magnification = 4;
  const controlInset = 48;
  let frame = 0;
  let active = false;
  let normalized = { x: 0.5, y: 0.5 };

  function hideLenses() {
    active = false;
    cancelAnimationFrame(frame);
    for (const item of stages) {
      item.stage.classList.remove('is-hover-zoom-active');
      item.lens.style.transform = 'translate3d(-999px, -999px, 0)';
    }
  }

  function drawLenses() {
    if (!active) return;

    for (const item of stages) {
      const { stage, video, lens, canvas, context } = item;
      const sourceWidth = video.videoWidth;
      const sourceHeight = video.videoHeight;
      const dpr = window.devicePixelRatio || 1;
      const canvasSize = Math.max(160, Math.round(lens.offsetWidth * dpr));

      if (canvas.width !== canvasSize || canvas.height !== canvasSize) {
        canvas.width = canvasSize;
        canvas.height = canvasSize;
      }

      const pointerX = normalized.x * stage.offsetWidth;
      const pointerY = normalized.y * stage.offsetHeight;
      lens.style.transform = `translate3d(${pointerX - lens.offsetWidth / 2}px, ${pointerY - lens.offsetHeight / 2}px, 0)`;

      if (sourceWidth && sourceHeight && video.readyState >= 2) {
        const sourceSide = Math.min(sourceWidth, sourceHeight);
        const sourceLeft = (sourceWidth - sourceSide) / 2;
        const sourceTop = (sourceHeight - sourceSide) / 2;
        const cropSide = sourceSide / magnification;
        const centerX = sourceLeft + normalized.x * sourceSide;
        const centerY = sourceTop + normalized.y * sourceSide;
        const cropX = Math.min(Math.max(centerX - cropSide / 2, 0), sourceWidth - cropSide);
        const cropY = Math.min(Math.max(centerY - cropSide / 2, 0), sourceHeight - cropSide);

        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(video, cropX, cropY, cropSide, cropSide, 0, 0, canvasSize, canvasSize);
      }
    }

    frame = requestAnimationFrame(drawLenses);
  }

  function updateFromEvent(event, originStage) {
    const rect = originStage.getBoundingClientRect();
    normalized.x = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
    normalized.y = Math.min(Math.max((event.clientY - rect.top) / rect.height, 0), 1);

    const originY = normalized.y * originStage.offsetHeight;
    originStage.classList.toggle('is-hover-zoom-active', originY <= originStage.offsetHeight - controlInset);
    drawLenses();
  }

  function activateRow(originStage, event) {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    for (const item of stages) {
      item.video.preload = 'auto';
      item.stage.classList.add('is-hover-zoom-active');
    }

    active = true;
    cancelAnimationFrame(frame);
    updateFromEvent(event, originStage);
  }

  for (const item of stages) {
    item.stage.addEventListener('pointerenter', (event) => activateRow(item.stage, event));
    item.stage.addEventListener('pointermove', (event) => {
      if (active) updateFromEvent(event, item.stage);
    });
  }

  comparisonGrid.addEventListener('pointerleave', hideLenses);
  window.addEventListener('pagehide', hideLenses, { once: true });
}

const pipeline = document.querySelector('[data-pipeline]');
const pipelineStatus = document.querySelector('[data-pipeline-status]');
const pipelinePause = document.querySelector('[data-pipeline-pause]');
const pipelineReplay = document.querySelector('[data-pipeline-replay]');

if (pipeline && pipelineStatus && pipelinePause && pipelineReplay) {
  const stages = [
    '01 / Multi-view observations',
    '02 / Encode a latent field',
    '03 / Voxelize query supports',
    '04 / Cross-attend Q with KV',
    '05 / Decode 4D Gaussians',
    '06 / Render background + foreground',
    '07 / BAST Strategy',
  ];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let stage = 0;
  let timer;
  let visible = false;
  let paused = false;

  const pipelineBoard = pipeline.querySelector('.pipeline-board');
  const pipelineFlow = pipeline.querySelector('.pipeline-flow');
  const edgeEndpoints = {
    'input-encoder': ['.pipeline-input', '.module-encoder', 'under-supports'],
    'encoder-latent': ['.module-encoder', '.module-latent', 'direct'],
    'background-voxelize': ['.support-background', '.sample-background', 'direct'],
    'foreground-voxelize': ['.support-foreground', '.sample-foreground', 'direct'],
    'background-merge': ['.sample-background', '.module-query', 'branch-merge'],
    'foreground-merge': ['.sample-foreground', '.module-query', 'branch-merge'],
    'merge-query': ['.pipeline-samples', '.module-query', 'merge-query'],
    'query-cross': ['.module-query', '.module-cross', 'query-cross'],
    'latent-cross': ['.module-latent', '.module-cross', 'direct'],
    'cross-decoder': ['.module-cross', '.module-decoder', 'direct'],
    'decoder-output-trunk': ['.module-decoder', '.pipeline-output', 'output-trunk'],
    'decoder-background': ['.module-decoder', '.output-background-card', 'output-branch'],
    'decoder-foreground': ['.module-decoder', '.output-foreground-card', 'output-branch'],
  };

  function updateFlow() {
    if (!pipelineBoard || !pipelineFlow || window.matchMedia('(max-width: 760px)').matches) return;
    const board = pipelineBoard.getBoundingClientRect();
    pipelineFlow.setAttribute('viewBox', `0 0 ${board.width} ${board.height}`);
    pipelineFlow.querySelectorAll('[data-edge]').forEach((path) => {
      const [fromSelector, toSelector, direction] = edgeEndpoints[path.dataset.edge];
      const from = pipelineBoard.querySelector(fromSelector)?.getBoundingClientRect();
      const to = pipelineBoard.querySelector(toSelector)?.getBoundingClientRect();
      if (!from || !to) return;
      const source = {
        left: from.left - board.left,
        right: from.right - board.left,
        top: from.top - board.top,
        bottom: from.bottom - board.top,
      };
      const target = {
        left: to.left - board.left,
        right: to.right - board.left,
        top: to.top - board.top,
        bottom: to.bottom - board.top,
      };
      source.centerX = (source.left + source.right) / 2;
      source.centerY = (source.top + source.bottom) / 2;
      target.centerX = (target.left + target.right) / 2;
      target.centerY = (target.top + target.bottom) / 2;

      if (direction === 'direct') {
        path.setAttribute('d', `M ${source.right} ${source.centerY} H ${target.left}`);
      } else if (direction === 'under-supports') {
        const laneY = target.centerY;
        path.setAttribute('d', `M ${source.centerX} ${source.bottom} V ${laneY} H ${target.left}`);
      } else if (direction === 'branch-merge') {
        const mergeX = target.left - Math.min(34, board.width * .028);
        path.setAttribute('d', `M ${source.right} ${source.centerY} H ${mergeX} V ${target.centerY}`);
      } else if (direction === 'merge-query') {
        const mergeX = target.left - Math.min(34, board.width * .028);
        path.setAttribute('d', `M ${mergeX} ${target.centerY} H ${target.left}`);
      } else if (direction === 'query-cross') {
        path.setAttribute('d', `M ${source.centerX} ${source.bottom} V ${target.top}`);
      } else if (direction === 'vertical-up') {
        path.setAttribute('d', `M ${source.centerX} ${source.top} V ${target.bottom}`);
      } else if (direction === 'output-trunk') {
        const trunkX = target.right + Math.min(54, board.width * .05);
        path.setAttribute('d', `M ${source.right} ${source.centerY} H ${trunkX}`);
      } else if (direction === 'output-branch') {
        const output = pipelineBoard.querySelector('.pipeline-output')?.getBoundingClientRect();
        if (!output) return;
        const trunkX = output.right - board.left + Math.min(54, board.width * .05);
        path.setAttribute('d', `M ${trunkX} ${source.centerY} V ${target.centerY} H ${target.right}`);
      }
    });
  }

  function renderStage() {
    pipeline.dataset.stage = String(stage + 1);
    pipelineStatus.textContent = stages[stage];
    pipeline.querySelectorAll('[data-stage-node]').forEach((node) => {
      const nodeStages = node.dataset.stageNode.split(/\s+/).map(Number);
      node.classList.toggle('is-active', nodeStages.includes(stage + 1));
    });
    pipeline.querySelectorAll('[data-flow]').forEach((path) => {
      path.classList.toggle('is-active', Number(path.dataset.flow) === stage + 1);
    });
    window.requestAnimationFrame(updateFlow);
  }

  function stopTimer() {
    window.clearTimeout(timer);
    timer = undefined;
  }

  function schedule() {
    stopTimer();
    if (!visible || paused || reducedMotion.matches) return;
    timer = window.setTimeout(() => {
      stage = (stage + 1) % stages.length;
      renderStage();
      schedule();
    }, stage === stages.length - 1 ? 2800 : 1800);
  }

  function setPaused(nextPaused) {
    paused = nextPaused;
    pipelinePause.innerHTML = paused ? '&#9654;' : '&#10074;&#10074;';
    pipelinePause.setAttribute('aria-label', paused ? 'Play pipeline animation' : 'Pause pipeline animation');
    pipelinePause.title = paused ? 'Play animation' : 'Pause animation';
    schedule();
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  }, { threshold: 0.35 });
  observer.observe(pipeline);
  new ResizeObserver(() => window.requestAnimationFrame(updateFlow)).observe(pipelineBoard);
  window.addEventListener('resize', updateFlow);

  pipelinePause.addEventListener('click', () => setPaused(!paused));
  pipelineReplay.addEventListener('click', () => {
    stage = 0;
    renderStage();
    setPaused(false);
  });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      stage = stages.length - 1;
      renderStage();
    }
    schedule();
  });
  if (reducedMotion.matches) stage = stages.length - 1;
  renderStage();
}

// Jump to the selected chapter in the project video.
{
  const video = document.querySelector(".abstract-video");
  const chapters = document.querySelectorAll(".video-chapters button");
  chapters.forEach((button) => button.addEventListener("click", () => {
    video.currentTime = Number(button.dataset.videoTime);
    video.play().catch(() => {});
  }));
  video?.addEventListener("timeupdate", () => {
    const t = video.currentTime;
    const active = t >= 47 ? 3 : t >= 42.5 ? 2 : t >= 33 ? 1 : t >= 11 ? 0 : -1;
    chapters.forEach((button, i) => button.setAttribute("aria-pressed", String(i === active)));
  });
}

const citationCopy = document.querySelector('.citation-copy');
if (citationCopy) {
  citationCopy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(citationCopy.parentElement.querySelector('code').textContent);
      citationCopy.textContent = 'Copied!';
    } catch {
      citationCopy.textContent = 'Copy failed';
    }
    setTimeout(() => { citationCopy.textContent = 'Copy'; }, 2000);
  });
}
