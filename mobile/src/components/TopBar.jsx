import React, { useState, useEffect } from 'react';

const TABS = [
  { id: 'track3d', label: 'CIRCUITO 3D', short: 'PISTA' },
  { id: 'motec2d', label: 'MOTEC', short: 'MOTEC' },
  { id: 'engineering', label: 'ENGENHARIA', short: 'ENG' },
  { id: 'weather', label: 'METEOROLOGIA', short: 'RADAR' },
];

export function TopBar({
  serverStatus,
  carInfo,
  nativeUdpAvailable,
  onUpdateConfig,
  viewMode,
  onChangeViewMode,
  cockpitMode,
  onToggleCockpitMode,
}) {
  const [ipInput, setIpInput] = useState(serverStatus.psIp || '');
  const [bridgeInput, setBridgeInput] = useState(serverStatus.bridgeHost || '');
  const [revealIp, setRevealIp] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (serverStatus.psIp && !ipInput) {
      setIpInput(serverStatus.psIp);
    }
  }, [serverStatus.psIp]);

  useEffect(() => {
    if (serverStatus.bridgeHost && !bridgeInput) {
      setBridgeInput(serverStatus.bridgeHost);
    }
  }, [serverStatus.bridgeHost]);

  const handleSaveIp = (e) => {
    e.preventDefault();
    if (nativeUdpAvailable) {
      onUpdateConfig({ psIp: ipInput.trim(), mode: 'gt7' });
    } else {
      onUpdateConfig({
        psIp: ipInput.trim(),
        bridgeHost: bridgeInput.trim(),
        mode: 'gt7',
      });
    }
  };

  const isSim = serverStatus.mode === 'simulator';

  if (cockpitMode) {
    return (
      <div className="cockpit-floating-controls">
        <div className="cockpit-mini-views">
          {TABS.map((tb) => (
            <button
              key={tb.id}
              type="button"
              className={viewMode === tb.id ? 'active' : ''}
              onClick={() => onChangeViewMode(tb.id)}
            >
              {tb.short}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="cockpit-exit-pill"
          onClick={onToggleCockpitMode}
          title="Mostrar barra superior"
        >
          <span className={`status-dot ${isSim ? 'sim' : serverStatus.gt7Live ? 'live' : 'wait'}`} />
          {isSim ? 'DEMO' : serverStatus.gt7Live ? 'GT7 LIVE' : 'AGUARDANDO PS'} · BARRA
        </button>
      </div>
    );
  }

  let statusDotClass = 'wait';
  let statusText = 'AGUARDANDO CONSOLE';

  if (isSim) {
    statusDotClass = 'sim';
    statusText = 'SIMULADOR · 60 Hz';
  } else if (serverStatus.gt7Live) {
    statusDotClass = 'live';
    statusText = `GT7 (${serverStatus.packetType}) · ${serverStatus.packetRateHz} Hz`;
  } else if (!nativeUdpAvailable && !serverStatus.wsConnected) {
    statusDotClass = 'err';
    statusText = 'EXPO GO · INFORME PONTE PC';
  } else if (serverStatus.psIp) {
    statusDotClass = 'wait';
    statusText = 'AGUARDANDO PS5/PS4';
  } else {
    statusDotClass = 'wait';
    statusText = 'BUSCA AUTO WI-FI ATIVA';
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand-badge">
          <span className="brand-gt">GT7</span>
          <span className="brand-motec">ANDROID</span>
        </div>

        <div className="view-switch">
          {TABS.map((tb) => (
            <button
              key={tb.id}
              type="button"
              className={`view-btn ${viewMode === tb.id ? 'active' : ''}`}
              onClick={() => onChangeViewMode(tb.id)}
            >
              {tb.label}
            </button>
          ))}
        </div>

        <div className="mode-switch">
          <button
            type="button"
            className={`mode-btn ${isSim ? 'active-sim' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'simulator' })}
          >
            DEMO
          </button>
          <button
            type="button"
            className={`mode-btn ${!isSim ? 'active-live' : ''}`}
            onClick={() => onUpdateConfig({ mode: 'gt7' })}
          >
            PS5 / PS4 LIVE
          </button>
        </div>

        <span className={`native-badge-pill ${nativeUdpAvailable ? 'direct' : 'bridge'}`}>
          {nativeUdpAvailable ? 'UDP DIRETO' : 'MODO PONTE'}
        </span>

        <div className="conn-indicator">
          <span className={`status-dot ${statusDotClass}`} />
          <span className="conn-label">{statusText}</span>
        </div>

        {carInfo?.id > 0 && (
          <div className="topbar-car-badge" title="Carro detectado na sessao">
            <span className="tcb-maker">{carInfo.maker}</span>
            <strong className="tcb-name">{carInfo.name}</strong>
          </div>
        )}
      </div>

      <div className="topbar-right">
        {!isSim && (
          <form className="ip-form" onSubmit={handleSaveIp}>
            {!nativeUdpAvailable && (
              <input
                type={revealIp ? 'text' : 'password'}
                className="ip-input"
                placeholder="Host PC (ex: IP:3001)"
                value={bridgeInput}
                onChange={(e) => setBridgeInput(e.target.value)}
                autoComplete="off"
              />
            )}
            <input
              type={revealIp ? 'text' : 'password'}
              className="ip-input"
              placeholder={nativeUdpAvailable ? 'IP do PS5/PS4 (ou auto)' : 'IP do PS5/PS4'}
              value={ipInput}
              onChange={(e) => setIpInput(e.target.value)}
              autoComplete="off"
            />
            <button
              type="button"
              className="btn-icon"
              onClick={() => setRevealIp((v) => !v)}
              title={revealIp ? 'Ocultar IP' : 'Mostrar IP'}
            >
              {revealIp ? 'OCULTAR' : 'VER IP'}
            </button>
            <button type="submit" className="btn-connect">
              CONECTAR PS
            </button>
          </form>
        )}

        <button
          type="button"
          className="btn-icon"
          onClick={() => setShowHelp((v) => !v)}
          title="Instrucoes de conexao Wi-Fi direta com PS4/PS5"
        >
          CONEXÃO / WI-FI
        </button>

        <button
          type="button"
          className="btn-cockpit"
          onClick={onToggleCockpitMode}
          title="Ocultar barra superior para uso no cockpit"
        >
          COCKPIT
        </button>
      </div>

      {serverStatus.udpError && !isSim && (
        <div className="udp-warning">{serverStatus.udpError}</div>
      )}

      {showHelp && (
        <div className="help-popover">
          <div className="help-header">
            <strong>Conexão Direta Android ↔ PS4 / PS5 (Sem PC)</strong>
            <button type="button" onClick={() => setShowHelp(false)}>
              ✕
            </button>
          </div>
          <ol>
            <li>Conecte o celular/tablet Android na mesma rede Wi-Fi do seu PS4 ou PS5.</li>
            <li>
              No APK instalado (<strong>UDP DIRETO</strong>), basta tocar em{' '}
              <strong>PS5 / PS4 LIVE</strong>: o app busca o console automaticamente via UDP{' '}
              <code>33739/33740</code>.
            </li>
            <li>
              Caso seu roteador bloqueie broadcast Wi-Fi, confira o IP no PlayStation em{' '}
              <code>Configurações → Rede → Status da Conexão</code>, informe no campo mascarado e
              toque em <strong>CONECTAR PS</strong>.
            </li>
            <li>
              Toque em <strong>COCKPIT</strong> para ocultar a barra superior no suporte do volante.
            </li>
          </ol>
        </div>
      )}
    </header>
  );
}
