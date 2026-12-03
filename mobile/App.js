import React, { useEffect, useRef, useState, useCallback } from 'react';
import { AppState, Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import { NavigationBar } from 'expo-navigation-bar';
import * as ScreenOrientation from 'expo-screen-orientation';
import AsyncStorage from '@react-native-async-storage/async-storage';

import TelemetryDomView from './src/dom/TelemetryDomView.jsx';
import {
  isNativeUdpAvailable,
  startGt7Udp,
  setGt7PsIp,
  stopGt7Udp,
  addGt7PacketListener,
  addGt7StatusListener,
} from './modules/gt7-udp/index.js';

const STORAGE_KEY = '@gt7_telemetry_android_cfg_v1';

export default function App() {
  useKeepAwake();

  const domRef = useRef(null);
  const activeCfgRef = useRef({ mode: 'simulator', psIp: '', bridgeHost: '' });
  const [storedConfig, setStoredConfig] = useState({
    loaded: false,
    mode: 'simulator',
    psIp: '',
    bridgeHost: '',
  });

  // Trava a orientacao em paisagem (landscape) para uso no cockpit / volante
  useEffect(() => {
    async function lockLandscape() {
      if (Platform.OS === 'web') return;
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
      } catch {
        // Ignora caso o dispositivo restrinja rotacao via sistema
      }
    }
    lockLandscape();
  }, []);

  // Carrega configuracao salva (sem nunca expor IP em texto aberto na tela)
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!mounted) return;
        if (raw) {
          const parsed = JSON.parse(raw);
          const next = {
            mode: parsed?.mode === 'gt7' ? 'gt7' : 'simulator',
            psIp: typeof parsed?.psIp === 'string' ? parsed.psIp : '',
            bridgeHost: typeof parsed?.bridgeHost === 'string' ? parsed.bridgeHost : '',
          };
          activeCfgRef.current = next;
          setStoredConfig({ loaded: true, ...next });
        } else {
          setStoredConfig((prev) => ({ ...prev, loaded: true }));
        }
      })
      .catch(() => {
        if (mounted) setStoredConfig((prev) => ({ ...prev, loaded: true }));
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Escuta pacotes UDP nativos de 60 Hz do Kotlin e repassa direto para o motor V8 DOM
  useEffect(() => {
    if (!isNativeUdpAvailable) return undefined;

    const pktSub = addGt7PacketListener((evt) => {
      if (evt?.b64) {
        domRef.current?.onRawUdpPacket?.(evt.b64, evt.timestamp);
      }
    });

    const statusSub = addGt7StatusListener((evt) => {
      if (evt?.state) {
        domRef.current?.onUdpStatus?.(evt.state, evt.detail || null);
      }
    });

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && activeCfgRef.current.mode === 'gt7') {
        startGt7Udp(activeCfgRef.current.psIp).catch(() => {});
      } else if (nextState === 'background') {
        stopGt7Udp().catch(() => {});
      }
    });

    return () => {
      pktSub.remove();
      statusSub.remove();
      appStateSub.remove();
      stopGt7Udp().catch(() => {});
    };
  }, []);

  const handleSaveConfig = useCallback((nextCfg) => {
    activeCfgRef.current = nextCfg;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(nextCfg)).catch(() => {});
  }, []);

  const handleNativeCommand = useCallback((cmd) => {
    if (!isNativeUdpAvailable || !cmd) return;
    if (cmd.action === 'start') {
      startGt7Udp(cmd.psIp || '').catch(() => {});
    } else if (cmd.action === 'setPsIp') {
      setGt7PsIp(cmd.psIp || '').catch(() => {});
    } else if (cmd.action === 'stop') {
      stopGt7Udp().catch(() => {});
    }
  }, []);

  return (
    <View style={styles.root}>
      <StatusBar hidden style="light" />
      {Platform.OS === 'android' && <NavigationBar hidden style="light" />}
      {storedConfig.loaded && (
        <TelemetryDomView
          ref={domRef}
          initialMode={storedConfig.mode}
          initialPsIp={storedConfig.psIp}
          initialBridgeHost={storedConfig.bridgeHost}
          nativeUdpAvailable={isNativeUdpAvailable}
          onSaveConfig={handleSaveConfig}
          onNativeCommand={handleNativeCommand}
          dom={{
            scrollEnabled: false,
            bounces: false,
            overScrollMode: 'never',
            showsVerticalScrollIndicator: false,
            showsHorizontalScrollIndicator: false,
            style: styles.domWebView,
            containerStyle: styles.domWebView,
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#05070b',
  },
  domWebView: {
    flex: 1,
    backgroundColor: '#05070b',
  },
});
