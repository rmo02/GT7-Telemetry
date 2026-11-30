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
  onUpdateConfig,
  viewMode,
  onChangeViewMode,
  cockpitMode,
  onToggleCockpitMode,
}) {
  const [ipInput, setIpInput] = useState(serverStatus.psIp || '');
  const [revealIp, setRevealIp] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (serverStatus.psIp && !ipInput) {
      setIpInput(serverStatus.psIp);
    }
  }, [serverStatus.psIp]);

  const handleSaveIp = (e) => {
    e.preventDefault();
    onUpdateConfig({ psIp: ipInput.trim(), mode: 'gt7' });
  };

  const isSim = serverStatus.mode === 'simulator';
  const mobileUrl = `http://${serverStatus.lanIp}:${serverStatus.uiPort}`;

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
          title="Mostrar barra de configuracao"
        >
          <span className={`status-dot ${isSim ? 'sim' : serverStatus.gt7Live ? 'live' : 'wait'}`} />
          {isSim ? 'DEMO' : serverStatus.gt7Live ? 'GT7 LIVE' : 'AGUARDANDO PS'} · SAIR
        </button>
      </div>
    );
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand-badge">
          <span className="brand-gt">GT7</span>
          <span className="brand-motec">TELEMETRY</span>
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

        <div className="conn-indicator">
          <span
            className={`status-dot ${
              !serverStatus.wsConnected
                ? 'err'
                : isSim
                ? 'sim'
                : serverStatus.gt7Live
                ? 'live'
                : 'wait'
            }`}
          />
          <span className="conn-label">
            {!serverStatus.wsConnected
              ? 'OFFLINE'
              : isSim
              ? 'SIMULADOR · 60 Hz'
              : serverStatus.gt7Live
              ? `GT7 (${serverStatus.packetType}) · ${serverStatus.packetRateHz} Hz`
              : serverStatus.psIp
              ? 'AGUARDANDO CONSOLE'
              : 'CONFIGURE O CONSOLE'}
          </span>
        </div>

        {carInfo?.id > 0 && (
          <div className="topbar-car-badge" title="Carro detectado na sessao">
            <span className="tcb-maker">{carInfo.maker}</span>
            <strong className="tcb-name">{carInfo.name}</strong>
          </div>
        )}
      </div>

      <div className="topbar-right">
        {/* Campo de IP so aparece no modo PS5/PS4 LIVE e vem mascarado por privacidade */}
        {!isSim && (
          <form className="ip-form" onSubmit={handleSaveIp}>
            <input
              type={revealIp ? 'text' : 'password'}
              className="ip-input"
              placeholder="IP do PS5/PS4"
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
          title="Instrucoes de conexao e link para celular"
        >
          CONEXÃO / WI-FI
        </button>

        <button
          type="button"
          className="btn-cockpit"
          onClick={onToggleCockpitMode}
          title="Modo Tela Cheia para o volante"
        >
          TELA CHEIA
        </button>
      </div>

      {serverStatus.udpError && !isSim && (
        <div className="udp-warning">{serverStatus.udpError}</div>
      )}

      {showHelp && (
        <div className="help-popover">
          <div className="help-header">
            <strong>Como conectar ao PS4 / PS5 e Celular</strong>
            <button type="button" onClick={() => setShowHelp(false)}>
              ✕
            </button>
          </div>
          <ol>
            <li>Deixe o PS4/PS5 e este PC na mesma rede local (cabo ou Wi-Fi).</li>
            <li>
              No PlayStation, confira o IP em{' '}
              <code>Configurações → Rede → Status da Conexão → Exibir Status</code>.
            </li>
            <li>
              Selecione <strong>PS5 / PS4 LIVE</strong> no topo, informe o IP e clique em{' '}
              <strong>CONECTAR PS</strong>.
            </li>
            <li>
              <strong>Abrir no celular/tablet na mesma rede:</strong> acesse{' '}
              <code>{mobileUrl}</code> e toque em <strong>TELA CHEIA</strong>.
            </li>
          </ol>
        </div>
      )}
    </header>
  );
}
