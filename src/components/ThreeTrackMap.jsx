// Mapa de Telemetria 3D da Pista em Three.js!
// Centralizado automaticamente conforme proporcao do card, com controles de Zoom (+/- e roda do mouse) e camera Helicoptero panoramica.

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

function createRibbonGeometry(vec3Points, isClosed, halfWidth, colorFn) {
  const count = vec3Points.length;
  const segCount = isClosed ? count : count - 1;
  const positions = new Float32Array((segCount + 1) * 2 * 3);
  const colors = new Float32Array((segCount + 1) * 2 * 3);
  const indices = [];
  const tmpColor = new THREE.Color();

  for (let i = 0; i <= segCount; i++) {
    const idxCurr = isClosed ? i % count : Math.min(count - 1, i);
    const idxNext = isClosed ? (i + 1) % count : Math.min(count - 1, i + 1);
    const idxPrev = isClosed ? (i - 1 + count) % count : Math.max(0, i - 1);

    const curr = vec3Points[idxCurr];
    const next = vec3Points[idxNext];
    const prev = vec3Points[idxPrev];

    const tangent = new THREE.Vector3().subVectors(next.pos, prev.pos);
    tangent.y = 0;
    if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
    tangent.normalize();

    const perp = new THREE.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(halfWidth);
    const left = new THREE.Vector3().addVectors(curr.pos, perp);
    const right = new THREE.Vector3().subVectors(curr.pos, perp);

    const vIdx = i * 6;
    positions[vIdx] = left.x;
    positions[vIdx + 1] = left.y;
    positions[vIdx + 2] = left.z;
    positions[vIdx + 3] = right.x;
    positions[vIdx + 4] = right.y;
    positions[vIdx + 5] = right.z;

    colorFn(curr, tmpColor);
    colors[vIdx] = tmpColor.r;
    colors[vIdx + 1] = tmpColor.g;
    colors[vIdx + 2] = tmpColor.b;
    colors[vIdx + 3] = tmpColor.r;
    colors[vIdx + 4] = tmpColor.g;
    colors[vIdx + 5] = tmpColor.b;

    if (i < segCount) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function buildTrackScene(trackData, fallbackCoords) {
  const group = new THREE.Group();
  const basePath = Array.isArray(trackData?.basePath) ? trackData.basePath : [];
  const livePoints = Array.isArray(trackData?.points) ? trackData.points : [];
  const isClosed = Boolean(trackData?.isClosed);

  const hasBase = basePath.length >= 4;
  const hasLive = livePoints.length >= 2;

  if (!hasBase && livePoints.length === 0) {
    const cx = fallbackCoords?.x || 0;
    const cy = fallbackCoords?.y || 0;
    const cz = fallbackCoords?.z || 0;
    return {
      group,
      norm: { cx, cy, cz, scale: 0.035, yExaggeration: 2.2, maxSpan: 16 },
    };
  }

  let minX = Infinity, maxX = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let minY = Infinity, maxY = -Infinity;

  if (hasBase) {
    for (const bp of basePath) {
      if (bp[0] < minX) minX = bp[0];
      if (bp[0] > maxX) maxX = bp[0];
      if (bp[1] < minZ) minZ = bp[1];
      if (bp[1] > maxZ) maxZ = bp[1];
    }
  }

  for (const lp of livePoints) {
    if (!hasBase) {
      if (lp[0] < minX) minX = lp[0];
      if (lp[0] > maxX) maxX = lp[0];
      if (lp[2] < minZ) minZ = lp[2];
      if (lp[2] > maxZ) maxZ = lp[2];
    }
    if (lp[1] < minY) minY = lp[1];
    if (lp[1] > maxY) maxY = lp[1];
  }

  if (!Number.isFinite(minY)) {
    minY = fallbackCoords?.y || 0;
    maxY = minY;
  }

  const cx = (minX + maxX) / 2;
  const cy = minY;
  const cz = (minZ + maxZ) / 2;
  const spanXZ = Math.max(120, maxX - minX, maxZ - minZ);
  // Normaliza para caber com folga elegante dentro de ~15 unidades 3D
  const scale = 15.0 / spanXZ;
  const yExaggeration = 2.2;
  const midHeight = Math.max(0.2, ((maxY - minY) * scale * yExaggeration) / 2);

  // 1) Circuito Base Completo
  if (hasBase && !isClosed) {
    const baseVecs = basePath.map((bp) => ({
      pos: new THREE.Vector3((bp[0] - cx) * scale, 0.1, (bp[1] - cz) * scale),
    }));

    const baseGeo = createRibbonGeometry(baseVecs, true, 0.16, (_, col) => {
      col.setHex(0x1e3a5f);
    });
    const baseMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    group.add(new THREE.Mesh(baseGeo, baseMat));

    const centerLinePts = baseVecs.map((v) => new THREE.Vector3(v.pos.x, 0.12, v.pos.z));
    centerLinePts.push(centerLinePts[0].clone());
    const lineGeo = new THREE.BufferGeometry().setFromPoints(centerLinePts);
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
    });
    group.add(new THREE.Line(lineGeo, lineMat));

    const startGate = new THREE.Mesh(
      new THREE.TorusGeometry(0.28, 0.032, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    startGate.position.copy(baseVecs[0].pos);
    group.add(startGate);
  }

  // 2) Fita de Telemetria 3D Viva
  if (hasLive) {
    const cGreen = new THREE.Color(0x00e676);
    const cRed = new THREE.Color(0xff1744);
    const cCyan = new THREE.Color(0x00e5ff);

    const liveVecs = livePoints.map((p) => ({
      pos: new THREE.Vector3(
        (p[0] - cx) * scale,
        (p[1] - cy) * scale * yExaggeration + 0.14,
        (p[2] - cz) * scale
      ),
      speed: p[3] || 0,
      thr: p[4] || 0,
      brk: p[5] || 0,
    }));

    const liveGeo = createRibbonGeometry(liveVecs, isClosed, 0.15, (curr, outCol) => {
      if (curr.brk > 18) {
        outCol.lerpColors(cCyan, cRed, Math.min(1, curr.brk / 75));
      } else if (curr.thr > 50 && curr.speed > 205) {
        outCol.lerpColors(cGreen, cCyan, Math.min(1, (curr.speed - 205) / 80));
      } else {
        outCol.copy(cGreen);
      }
    });

    const liveMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    group.add(new THREE.Mesh(liveGeo, liveMat));

    const pillarPositions = [];
    const step = Math.max(2, Math.floor(liveVecs.length / 75));
    for (let i = 0; i < liveVecs.length; i += step) {
      const p = liveVecs[i].pos;
      pillarPositions.push(p.x, 0, p.z, p.x, p.y, p.z);
    }
    if (pillarPositions.length > 0) {
      const pillarGeo = new THREE.BufferGeometry();
      pillarGeo.setAttribute('position', new THREE.Float32BufferAttribute(pillarPositions, 3));
      const pillarMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.25,
      });
      group.add(new THREE.LineSegments(pillarGeo, pillarMat));
    }

    if (isClosed) {
      const startGate = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.032, 8, 20),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      startGate.position.copy(liveVecs[0].pos);
      group.add(startGate);
    }
  }

  return {
    group,
    norm: { cx, cy, cz, scale, yExaggeration, midHeight },
  };
}

export function ThreeTrackMap({
  telemetryRef,
  trackData,
  availableTracks = [],
  onSelectManualTrack,
  isLiveGt7 = false,
  compact = false,
}) {
  // Por padrao abre na visao ORBITA 3D centralizada mostrando a pista inteira!
  const [followCar, setFollowCar] = useState(false);
  const mountRef = useRef(null);
  const followRef = useRef(followCar);
  const camCtrlRef = useRef({
    zoomFactor: 1.0,
    orbitYaw: 0.35,
    orbitPitch: 0.88,
    panX: 0,
    panZ: 0,
  });
  const trackStateRef = useRef({
    norm: { cx: 0, cy: 0, cz: 0, scale: 0.035, yExaggeration: 2.2, midHeight: 0.3 },
    rebuildFn: null,
  });

  useEffect(() => {
    followRef.current = followCar;
  }, [followCar]);

  const handleZoomStep = (delta) => {
    const c = camCtrlRef.current;
    c.zoomFactor = Math.max(0.35, Math.min(2.6, c.zoomFactor + delta));
  };

  const handleResetView = () => {
    const c = camCtrlRef.current;
    c.zoomFactor = 1.0;
    c.orbitYaw = 0.35;
    c.orbitPitch = 0.88;
    c.panX = 0;
    c.panZ = 0;
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 300);
    camera.position.set(0, 16, 16);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    const baseGrid = new THREE.GridHelper(22, 22, 0x1e293b, 0x0f172a);
    scene.add(baseGrid);

    let ribbonHolder = null;

    function rebuildTrack(td) {
      if (ribbonHolder) {
        scene.remove(ribbonHolder);
        ribbonHolder.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
      }
      const built = buildTrackScene(td, telemetryRef.current?.coords);
      ribbonHolder = built.group;
      trackStateRef.current.norm = built.norm;
      scene.add(ribbonHolder);
    }

    trackStateRef.current.rebuildFn = rebuildTrack;
    rebuildTrack(trackData);

    // Marcador luminoso 3D fino e elegante (Dardo proporcional a largura da pista!)
    const carMarker = new THREE.Group();
    const coneRadius = compact ? 0.12 : 0.085;
    const coneLength = compact ? 0.32 : 0.23;
    const coneGeo = new THREE.ConeGeometry(coneRadius, coneLength, 16);
    coneGeo.rotateX(Math.PI / 2);
    const coneMesh = new THREE.Mesh(
      coneGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    coneMesh.position.y = 0.18;
    carMarker.add(coneMesh);

    const pulseRing = new THREE.Mesh(
      new THREE.RingGeometry(compact ? 0.14 : 0.1, compact ? 0.22 : 0.16, 24),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    pulseRing.rotation.x = -Math.PI / 2;
    pulseRing.position.y = 0.11;
    carMarker.add(pulseRing);
    scene.add(carMarker);

    let isDragging = false;
    let isRightDrag = false;
    let prevX = 0;
    let prevY = 0;

    const dom = renderer.domElement;
    const onDown = (e) => {
      isDragging = true;
      isRightDrag = e.button === 2 || e.shiftKey;
      prevX = e.clientX;
      prevY = e.clientY;
    };
    const onMove = (e) => {
      if (!isDragging) return;
      const dx = e.clientX - prevX;
      const dy = e.clientY - prevY;
      prevX = e.clientX;
      prevY = e.clientY;

      const ctrl = camCtrlRef.current;
      if (isRightDrag) {
        ctrl.panX -= dx * 0.02 * ctrl.zoomFactor;
        ctrl.panZ -= dy * 0.02 * ctrl.zoomFactor;
      } else {
        ctrl.orbitYaw -= dx * 0.008;
        ctrl.orbitPitch = Math.max(0.28, Math.min(1.48, ctrl.orbitPitch + dy * 0.006));
      }
    };
    const onUp = () => {
      isDragging = false;
    };
    const onContext = (e) => e.preventDefault();
    const onWheel = (e) => {
      e.preventDefault();
      const ctrl = camCtrlRef.current;
      ctrl.zoomFactor = Math.max(
        0.35,
        Math.min(2.6, ctrl.zoomFactor + (e.deltaY > 0 ? 0.12 : -0.12))
      );
    };

    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('contextmenu', onContext);
    dom.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 10 && height > 10) {
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
          renderer.setSize(width, height, false);
        }
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const lookTarget = new THREE.Vector3(0, 0.3, 0);

    const animate = (now) => {
      rafId = requestAnimationFrame(animate);
      const t = telemetryRef.current;
      const { cx, cy, cz, scale, yExaggeration, midHeight } = trackStateRef.current.norm;
      const ctrl = camCtrlRef.current;

      // Compensa automaticamente cards estreitos/altos (aspect < 1) para a pista NUNCA cortar nas bordas!
      const aspectFit = camera.aspect < 1.05 ? 1 / Math.max(0.52, camera.aspect * 0.95) : 1.0;

      if (t?.coords) {
        const rawTx = (t.coords.x - cx) * scale;
        const rawTy = Math.max(0.12, (t.coords.y - cy) * scale * yExaggeration + 0.18);
        const rawTz = (t.coords.z - cz) * scale;

        const tx = Math.max(-13, Math.min(13, rawTx));
        const ty = Math.max(0.12, Math.min(8, rawTy));
        const tz = Math.max(-13, Math.min(13, rawTz));

        carMarker.position.lerp(new THREE.Vector3(tx, ty, tz), 0.35);
        carMarker.rotation.y = t.attitude?.yaw || 0;

        const pulse = 1 + 0.16 * Math.sin(now * 0.008);
        pulseRing.scale.set(pulse, pulse, 1);

        if (followRef.current) {
          // Visao Helicoptero Panoramica: mais alta, afastada e olhando ligeiramente a frente do carro!
          const heading = t.attitude?.yaw || 0;
          const dist = (compact ? 6.8 : 7.8) * ctrl.zoomFactor * Math.sqrt(aspectFit);
          const height = (compact ? 7.6 : 8.8) * ctrl.zoomFactor * Math.sqrt(aspectFit);
          const lookAhead = 1.35;

          const focusX = tx + Math.sin(heading) * lookAhead;
          const focusZ = tz + Math.cos(heading) * lookAhead;

          const desiredCam = new THREE.Vector3(
            tx - Math.sin(heading) * dist,
            ty + height,
            tz - Math.cos(heading) * dist
          );
          camera.position.lerp(desiredCam, 0.12);
          lookTarget.lerp(new THREE.Vector3(focusX, ty, focusZ), 0.18);
          camera.lookAt(lookTarget);
        } else {
          // Visao Orbita 3D: circuito 100% centralizado no card com rotacao suave e zoom livre!
          if (!isDragging) {
            ctrl.orbitYaw += 0.0014;
          }
          const baseRadius = compact ? 16.2 : 17.2;
          const radius = baseRadius * aspectFit * ctrl.zoomFactor;
          const centerFocus = new THREE.Vector3(ctrl.panX, midHeight || 0.3, ctrl.panZ);

          const desiredCam = new THREE.Vector3(
            centerFocus.x + Math.sin(ctrl.orbitYaw) * Math.cos(ctrl.orbitPitch) * radius,
            centerFocus.y + Math.sin(ctrl.orbitPitch) * radius,
            centerFocus.z + Math.cos(ctrl.orbitYaw) * Math.cos(ctrl.orbitPitch) * radius
          );
          camera.position.lerp(desiredCam, 0.12);
          lookTarget.lerp(centerFocus, 0.15);
          camera.lookAt(lookTarget);
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('contextmenu', onContext);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (ribbonHolder) {
        ribbonHolder.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
      }
      coneGeo.dispose();
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, [telemetryRef, compact]);

  useEffect(() => {
    if (trackStateRef.current.rebuildFn) {
      trackStateRef.current.rebuildFn(trackData);
    }
  }, [trackData]);

  const hasAnyTrack =
    (trackData?.basePath && trackData.basePath.length >= 4) ||
    (trackData?.points && trackData.points.length >= 2);

  const kmText = trackData?.lengthM ? ` · ${(trackData.lengthM / 1000).toFixed(2)} km` : '';

  return (
    <div className={`three-track-card motec-box ${compact ? 'compact' : 'full'}`}>
      <div className="box-header track-header-row">
        <span className="track-title-truncate" title={trackData?.trackName || ''}>
          {trackData?.trackName ? `${trackData.trackName}${kmText}` : 'MAPA 3D DA PISTA'}
        </span>

        <div className="track-legend-bar">
          {!compact && isLiveGt7 && availableTracks.length > 0 && onSelectManualTrack && (
            <select
              className="track-override-select"
              value={trackData?.confidence === 'manual' ? trackData?.trackId || 'auto' : 'auto'}
              onChange={(e) => onSelectManualTrack(e.target.value)}
              title="Deteccao automatica da pista (ou escolha manualmente)"
            >
              <option value="auto">Auto-Pista</option>
              {availableTracks.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className={`cam-pill ${!followCar ? 'active' : ''}`}
            onClick={() => setFollowCar(false)}
          >
            MAPA INTEIRO
          </button>
          <button
            type="button"
            className={`cam-pill ${followCar ? 'active' : ''}`}
            onClick={() => setFollowCar(true)}
          >
            HELICÓPTERO
          </button>
        </div>
      </div>

      <div ref={mountRef} className="three-canvas-host" title="Arraste para girar · Roda do mouse para Zoom" />

      {/* Controles flutuantes de Zoom (+/- e Centralizar) + Legenda */}
      <div className="track-floating-toolbar">
        {!compact && (
          <div className="track-color-legend">
            <span className="leg-dot green" /> ACEL
            <span className="leg-dot cyan" /> PLENO
            <span className="leg-dot red" /> FREIO
          </div>
        )}

        <div className="track-zoom-btns">
          <button type="button" onClick={() => handleZoomStep(-0.22)} title="Aproximar Zoom (+)">
            +
          </button>
          <button type="button" onClick={() => handleZoomStep(0.22)} title="Afastar Zoom (−)">
            −
          </button>
          <button type="button" onClick={handleResetView} title="Centralizar Mapa 3D">
            CENTRO
          </button>
        </div>
      </div>

      {!hasAnyTrack && (
        <div className="track-empty-hint">
          Entre na pista no Gran Turismo 7 para carregar o traçado 3D automaticamente!
        </div>
      )}
    </div>
  );
}
