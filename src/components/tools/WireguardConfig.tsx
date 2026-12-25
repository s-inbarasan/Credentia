import React, { useState, useEffect } from 'react';
import {
  Key,
  Copy,
  Download,
  RefreshCw,
  Smartphone,
  Server,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  generateWireguardPrivateKey,
  deriveWireguardPublicKey,
  generateWireguardPresharedKey,
  buildClientConfig,
  buildServerPeerSnippet,
} from '../../utils/wireguard';
import { CopyButton, DownloadButton, FieldLabel, InlineAlert, MetricTile } from '../ui/WorkbenchUI';

export const WireguardConfig: React.FC = () => {
  const [clientPrivKey, setClientPrivKey] = useState('');
  const [clientPubKey, setClientPubKey] = useState('');
  const [serverPubKey, setServerPubKey] = useState('8d3Zq09kNmG81L1R+Bv0T8vD5Q9P6yR2v1T0s8P7u4I=');
  const [presharedKey, setPresharedKey] = useState('');
  const [serverEndpoint, setServerEndpoint] = useState('vpn.example.com:51820');
  const [clientAddress, setClientAddress] = useState('10.8.0.2/24');
  const [clientDns, setClientDns] = useState('1.1.1.1, 1.0.0.1');
  const [allowedIps, setAllowedIps] = useState('0.0.0.0/0, ::/0');
  const [keepalive, setKeepalive] = useState(25);
  const [activeTab, setActiveTab] = useState<'client' | 'server'>('client');

  const regenerateKeys = () => {
    try {
      const priv = generateWireguardPrivateKey();
      const pub = deriveWireguardPublicKey(priv.base64);
      const psk = generateWireguardPresharedKey();
      setClientPrivKey(priv.base64);
      setClientPubKey(pub);
      setPresharedKey(psk.base64);
      toast.success('Generated fresh WireGuard Curve25519 keypair and PSK');
    } catch {
      toast.error('Failed to generate keypair');
    }
  };

  useEffect(() => {
    regenerateKeys();
  }, []);

  const handlePrivKeyChange = (val: string) => {
    setClientPrivKey(val);
    try {
      const pub = deriveWireguardPublicKey(val.trim());
      setClientPubKey(pub);
    } catch {
      setClientPubKey('Invalid private key (requires 32 bytes base64)');
    }
  };

  const clientConfig = buildClientConfig({
    clientPrivateKey: clientPrivKey,
    clientAddress,
    clientDns,
    serverPublicKey: serverPubKey,
    serverEndpoint,
    allowedIps,
    persistentKeepalive: keepalive,
    presharedKey: presharedKey || undefined,
  });

  const serverSnippet = buildServerPeerSnippet(
    clientPubKey.startsWith('Invalid') ? 'REPLACE_WITH_CLIENT_PUBLIC_KEY' : clientPubKey,
    clientAddress.split('/')[0] + '/32',
    presharedKey || undefined
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={regenerateKeys}
            className="inline-flex items-center gap-1.5 rounded-md border border-strong bg-surface-raised hover:bg-surface-hover px-3 py-1.5 text-xs font-medium text-ink transition-colors cursor-pointer min-h-[36px]"
          >
            <RefreshCw className="w-3.5 h-3.5 text-accent-ink" />
            <span>Generate New Keypair</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const psk = generateWireguardPresharedKey();
              setPresharedKey(psk.base64);
              toast.success('New Preshared Key (PSK) generated');
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface hover:bg-surface-raised px-3 py-1.5 text-xs text-ink-3 hover:text-ink transition-colors cursor-pointer min-h-[36px]"
          >
            <Key className="w-3.5 h-3.5 text-safe" />
            <span>Rotate PSK</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <DownloadButton
            filename="wg0-client.conf"
            content={clientConfig}
            label="Download .conf"
            className="min-h-[36px]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <MetricTile
          label="Curve25519 Algorithm"
          value="RFC 7748"
          sublabel="WireGuard Standard"
          tone="accent"
        />
        <MetricTile
          label="Key Length"
          value="256-bit (32 bytes)"
          sublabel="Base64 encoded (44 chars)"
          tone="default"
        />
        <MetricTile
          label="Symmetric Auth"
          value={presharedKey ? 'PSK Active' : 'Optional PSK'}
          sublabel="Post-quantum defense"
          tone="safe"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Left column: Keypair & network parameters */}
        <div className="space-y-4">
          <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-3.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Client Cryptographic Keys
            </h3>

            <div className="space-y-1">
              <FieldLabel htmlFor="wg-client-priv">Client Private Key</FieldLabel>
              <div className="relative">
                <input
                  id="wg-client-priv"
                  type="text"
                  value={clientPrivKey}
                  onChange={(e) => handlePrivKeyChange(e.target.value)}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none pr-10"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                  <CopyButton text={clientPrivKey} size="sm" />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <FieldLabel htmlFor="wg-client-pub">Client Derived Public Key</FieldLabel>
              <div className="relative">
                <input
                  id="wg-client-pub"
                  type="text"
                  readOnly
                  value={clientPubKey}
                  className="w-full rounded-md border border-hairline bg-surface/60 px-3 py-2 text-xs font-mono text-ink-2 focus:outline-none pr-10 select-all"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                  <CopyButton text={clientPubKey} size="sm" />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <FieldLabel htmlFor="wg-psk">Preshared Key (Optional Post-Quantum Defense)</FieldLabel>
              <div className="relative">
                <input
                  id="wg-psk"
                  type="text"
                  value={presharedKey}
                  onChange={(e) => setPresharedKey(e.target.value)}
                  placeholder="Optional 32-byte Base64 key..."
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none pr-10"
                />
                <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                  <CopyButton text={presharedKey} size="sm" />
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-hairline bg-surface-inset p-4 space-y-3.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Server &amp; Network Routing
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <FieldLabel htmlFor="wg-client-ip">Client IP / Subnet</FieldLabel>
                <input
                  id="wg-client-ip"
                  type="text"
                  value={clientAddress}
                  onChange={(e) => setClientAddress(e.target.value)}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <FieldLabel htmlFor="wg-dns">Client DNS Resolver</FieldLabel>
                <input
                  id="wg-dns"
                  type="text"
                  value={clientDns}
                  onChange={(e) => setClientDns(e.target.value)}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <FieldLabel htmlFor="wg-server-pub">Server Public Key</FieldLabel>
              <input
                id="wg-server-pub"
                type="text"
                value={serverPubKey}
                onChange={(e) => setServerPubKey(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <FieldLabel htmlFor="wg-endpoint">Server Endpoint:Port</FieldLabel>
                <input
                  id="wg-endpoint"
                  type="text"
                  value={serverEndpoint}
                  onChange={(e) => setServerEndpoint(e.target.value)}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <FieldLabel htmlFor="wg-keepalive">PersistentKeepalive (s)</FieldLabel>
                <input
                  id="wg-keepalive"
                  type="number"
                  min="0"
                  max="300"
                  value={keepalive}
                  onChange={(e) => setKeepalive(Number(e.target.value) || 0)}
                  className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1">
              <FieldLabel htmlFor="wg-allowed">AllowedIPs (Routing Scope)</FieldLabel>
              <input
                id="wg-allowed"
                type="text"
                value={allowedIps}
                onChange={(e) => setAllowedIps(e.target.value)}
                className="w-full rounded-md border border-hairline bg-surface px-3 py-2 text-xs font-mono text-ink focus:border-accent focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Right column: Generated Configurations */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b border-hairline pb-2">
            <button
              type="button"
              onClick={() => setActiveTab('client')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'client'
                  ? 'bg-accent text-on-accent'
                  : 'bg-surface-raised text-ink-3 hover:text-ink'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Client wg0.conf</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('server')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'server'
                  ? 'bg-accent text-on-accent'
                  : 'bg-surface-raised text-ink-3 hover:text-ink'
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              <span>Server Peer Snippet</span>
            </button>
          </div>

          {activeTab === 'client' ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-ink-muted">
                  Client Interface Configuration
                </span>
                <CopyButton text={clientConfig} label="Copy client .conf" />
              </div>
              <pre className="rounded-md border border-hairline bg-surface-inset p-4 font-mono text-xs text-ink overflow-x-auto leading-relaxed select-all">
                {clientConfig}
              </pre>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-ink-muted">
                  Server wg0.conf Peer Block
                </span>
                <CopyButton text={serverSnippet} label="Copy server peer" />
              </div>
              <pre className="rounded-md border border-hairline bg-surface-inset p-4 font-mono text-xs text-ink overflow-x-auto leading-relaxed select-all">
                {serverSnippet}
              </pre>
            </div>
          )}

          <InlineAlert tone="safe" title="Zero Server Knowledge">
            Private keys are clamped and public keys derived strictly in browser RAM using Web Crypto CSPRNG and Curve25519 scalar multiplication. Nothing is uploaded or logged.
          </InlineAlert>
        </div>
      </div>
    </div>
  );
};
