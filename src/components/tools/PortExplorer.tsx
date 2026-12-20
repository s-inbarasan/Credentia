import React, { useState, useMemo } from 'react';
import { Search } from 'lucide-react';
import { CopyButton, DownloadButton, EmptyState, SegmentedControl, StatusBadge } from '../ui/WorkbenchUI';

interface PortIntel {
  port: number;
  service: string;
  protocol: 'TCP' | 'UDP' | 'TCP/UDP';
  risk: 'High' | 'Medium' | 'Low';
  vectors: string;
  desc: string;
  mitigation: string;
}

const PORT_REGISTRY: PortIntel[] = [
  { port: 20, service: 'FTP-Data', protocol: 'TCP', risk: 'Medium', vectors: 'Unencrypted bulk transfer, active-mode firewall holes', desc: 'FTP data channel for file transfers.', mitigation: 'Replace with SFTP over SSH (22) or FTPS with enforced TLS.' },
  { port: 21, service: 'FTP', protocol: 'TCP', risk: 'Medium', vectors: 'Anonymous login, cleartext credential sniffing, bounce attacks', desc: 'File Transfer Protocol control channel.', mitigation: 'Disable legacy FTP; enforce SFTP or explicit FTPS.' },
  { port: 22, service: 'SSH / SFTP', protocol: 'TCP', risk: 'Low', vectors: 'Brute-force stuffing, outdated OpenSSH vulnerabilities', desc: 'Encrypted remote shell and file transfer protocol.', mitigation: 'Disable password auth, require Ed25519 keys, restrict source IPs with VPN/allowlist.' },
  { port: 23, service: 'Telnet', protocol: 'TCP', risk: 'High', vectors: 'Cleartext eavesdropping, IoT botnets (Mirai)', desc: 'Unencrypted legacy remote terminal.', mitigation: 'Disable immediately and migrate to SSH.' },
  { port: 25, service: 'SMTP', protocol: 'TCP', risk: 'Medium', vectors: 'Open relay abuse, spoofing, banner harvesting', desc: 'Mail transfer routing between servers.', mitigation: 'Disable open relays, enforce STARTTLS, configure SPF/DKIM/DMARC.' },
  { port: 53, service: 'DNS', protocol: 'TCP/UDP', risk: 'Medium', vectors: 'Amplification DDoS, cache poisoning, zone transfer leaks', desc: 'Domain Name System resolution.', mitigation: 'Disable external recursion and AXFR, enable DNSSEC, prefer DoH/DoT.' },
  { port: 67, service: 'DHCP Server', protocol: 'UDP', risk: 'Medium', vectors: 'Rogue DHCP servers, ARP/DNS hijacking', desc: 'Dynamic IP assignment on local subnets.', mitigation: 'Enable DHCP snooping on managed switches; never expose externally.' },
  { port: 69, service: 'TFTP', protocol: 'UDP', risk: 'High', vectors: 'Unauthenticated file read/write, config theft', desc: 'Trivial File Transfer Protocol with no authentication.', mitigation: 'Disable externally; restrict strictly to isolated provisioning VLANs.' },
  { port: 80, service: 'HTTP', protocol: 'TCP', risk: 'Medium', vectors: 'MITM interception, session cookie theft, downgrade attacks', desc: 'Unencrypted web traffic.', mitigation: 'Serve 301 redirects to HTTPS and enforce HSTS preload.' },
  { port: 88, service: 'Kerberos', protocol: 'TCP/UDP', risk: 'High', vectors: 'AS-REP roasting, Kerberoasting, Golden Ticket forgery', desc: 'Active Directory ticket-based authentication.', mitigation: 'Keep KDC internal only, enforce AES-256 and long service account passwords.' },
  { port: 110, service: 'POP3', protocol: 'TCP', risk: 'Medium', vectors: 'Plaintext mailbox credentials', desc: 'Legacy email retrieval protocol.', mitigation: 'Migrate clients to POP3S (995) or IMAPS (993).' },
  { port: 111, service: 'Portmapper / RPCbind', protocol: 'TCP/UDP', risk: 'High', vectors: 'NFS enumeration, UDP amplification DDoS', desc: 'Unix RPC service mapper.', mitigation: 'Block at perimeter firewall; restrict to internal subnets.' },
  { port: 123, service: 'NTP', protocol: 'UDP', risk: 'Medium', vectors: 'monlist amplification DDoS, clock skew attacks on Kerberos/TOTP', desc: 'Network Time Protocol synchronization.', mitigation: 'Disable monlist/remote queries; restrict to trusted NTP peers.' },
  { port: 135, service: 'MSRPC', protocol: 'TCP', risk: 'High', vectors: 'DCOM abuse, NTLM relay, legacy worms', desc: 'Windows RPC Endpoint Mapper.', mitigation: 'Never expose to the public internet.' },
  { port: 137, service: 'NetBIOS-NS', protocol: 'UDP', risk: 'High', vectors: 'LLMNR/NBNS poisoning (Responder credential capture)', desc: 'Windows legacy name resolution.', mitigation: 'Disable NetBIOS over TCP/IP and block UDP 137-139 externally.' },
  { port: 139, service: 'NetBIOS-SSN', protocol: 'TCP', risk: 'High', vectors: 'Null sessions, SMB relay, share enumeration', desc: 'Windows NetBIOS session service.', mitigation: 'Disable NetBIOS over TCP/IP; block at perimeter.' },
  { port: 143, service: 'IMAP', protocol: 'TCP', risk: 'Medium', vectors: 'Cleartext authentication if STARTTLS is absent', desc: 'Mail synchronization protocol.', mitigation: 'Enforce IMAPS over TLS on port 993.' },
  { port: 161, service: 'SNMP', protocol: 'UDP', risk: 'High', vectors: 'Default public/private strings, network topology leaks, DDoS amplification', desc: 'Simple Network Management Protocol.', mitigation: 'Upgrade to SNMPv3 with authPriv; block UDP 161 externally.' },
  { port: 389, service: 'LDAP', protocol: 'TCP/UDP', risk: 'High', vectors: 'Anonymous bind disclosure, credential sniffing, CLDAP DDoS', desc: 'Directory service queries (cleartext).', mitigation: 'Require LDAPS (636) with channel binding; keep internal.' },
  { port: 443, service: 'HTTPS', protocol: 'TCP', risk: 'Low', vectors: 'Weak TLS ciphers, outdated web app dependencies', desc: 'HTTP over TLS encrypted web traffic.', mitigation: 'Enforce TLS 1.2/1.3, modern cipher suites, and security headers.' },
  { port: 445, service: 'SMB', protocol: 'TCP', risk: 'High', vectors: 'EternalBlue (MS17-010), ransomware lateral movement', desc: 'Server Message Block file sharing.', mitigation: 'Block TCP 445 at perimeter; enforce SMBv3 with signing and encryption.' },
  { port: 465, service: 'SMTPS', protocol: 'TCP', risk: 'Low', vectors: 'Weak SMTP credentials or missing MFA on relay accounts', desc: 'Implicit TLS mail submission.', mitigation: 'Require strong auth, TLS 1.2+, and per-user rate limits.' },
  { port: 514, service: 'Syslog', protocol: 'UDP', risk: 'Medium', vectors: 'Unauthenticated log spoofing, plaintext log interception', desc: 'Remote system logging transport.', mitigation: 'Use Syslog over TLS (6514) inside private management networks.' },
  { port: 587, service: 'SMTP Submission', protocol: 'TCP', risk: 'Low', vectors: 'Credential stuffing on mail submission accounts', desc: 'Authenticated mail submission with STARTTLS.', mitigation: 'Enforce STARTTLS, OAuth2/app passwords, and rate limiting.' },
  { port: 636, service: 'LDAPS', protocol: 'TCP', risk: 'Medium', vectors: 'Excessive bind privileges, weak service accounts', desc: 'Encrypted LDAP over TLS.', mitigation: 'Restrict to internal networks and apply least-privilege directory ACLs.' },
  { port: 873, service: 'Rsync', protocol: 'TCP', risk: 'High', vectors: 'Unauthenticated anonymous module read/write', desc: 'File synchronization daemon.', mitigation: 'Tunnel rsync over SSH (22) instead of exposing daemon port.' },
  { port: 993, service: 'IMAPS', protocol: 'TCP', risk: 'Low', vectors: 'Credential stuffing if legacy auth remains enabled', desc: 'Encrypted IMAP over TLS.', mitigation: 'Prefer OAuth2 + MFA; disable weak TLS versions.' },
  { port: 995, service: 'POP3S', protocol: 'TCP', risk: 'Low', vectors: 'Password reuse attacks on mail clients', desc: 'Encrypted POP3 over TLS.', mitigation: 'Enforce modern TLS and strong unique credentials.' },
  { port: 1433, service: 'MSSQL', protocol: 'TCP', risk: 'High', vectors: 'sa account brute-forcing, xp_cmdshell RCE', desc: 'Microsoft SQL Server listener.', mitigation: 'Never expose publicly; bind privately, disable sa, enforce TLS.' },
  { port: 1521, service: 'Oracle DB', protocol: 'TCP', risk: 'High', vectors: 'TNS listener poisoning, default account abuse', desc: 'Oracle Database network listener.', mitigation: 'Isolate inside private VPC; restrict via firewall and TCPS.' },
  { port: 1883, service: 'MQTT', protocol: 'TCP', risk: 'High', vectors: 'Unauthenticated IoT telemetry hijack/injection', desc: 'Lightweight IoT messaging broker.', mitigation: 'Migrate to MQTT over TLS (8883) with client cert or token auth.' },
  { port: 2049, service: 'NFS', protocol: 'TCP/UDP', risk: 'High', vectors: 'World-readable exports, root_squash misconfigurations', desc: 'Network File System sharing.', mitigation: 'Restrict exports to explicit internal CIDRs; keep root_squash enabled.' },
  { port: 2375, service: 'Docker API (Unenc.)', protocol: 'TCP', risk: 'High', vectors: 'Instant host root compromise via container mount', desc: 'Unencrypted Docker remote daemon socket.', mitigation: 'Never expose 2375; use SSH or mTLS on port 2376.' },
  { port: 2376, service: 'Docker API (TLS)', protocol: 'TCP', risk: 'Medium', vectors: 'Stolen client certificates, overly broad RBAC', desc: 'TLS-authenticated Docker daemon API.', mitigation: 'Restrict by IP allowlist and rotate client certificates regularly.' },
  { port: 3000, service: 'Dev / Node / Grafana', protocol: 'TCP', risk: 'Medium', vectors: 'Exposed debug endpoints, default admin dashboards', desc: 'Common web app development and dashboard port.', mitigation: 'Place behind authenticated reverse proxy with TLS.' },
  { port: 3306, service: 'MySQL / MariaDB', protocol: 'TCP', risk: 'High', vectors: 'Credential brute force, SQL injection escalation', desc: 'Relational database engine.', mitigation: 'Bind to 127.0.0.1 or private subnet; require TLS and least-privilege DB users.' },
  { port: 3389, service: 'RDP', protocol: 'TCP/UDP', risk: 'High', vectors: 'BlueKeep (CVE-2019-0708), ransomware initial access', desc: 'Windows Remote Desktop Protocol.', mitigation: 'Do not expose directly to internet; require VPN/ZTNA and MFA + NLA.' },
  { port: 5000, service: 'Registry / Flask', protocol: 'TCP', risk: 'Medium', vectors: 'Unauthenticated container image push/pull or debug PIN', desc: 'Docker registry or dev web framework port.', mitigation: 'Disable debug mode in production; enforce auth behind TLS proxy.' },
  { port: 5432, service: 'PostgreSQL', protocol: 'TCP', risk: 'High', vectors: 'Weak pg_hba.conf trust rules, exposed DB creds', desc: 'PostgreSQL database listener.', mitigation: 'Enforce scram-sha-256, private VPC binding, and TLS connections.' },
  { port: 5601, service: 'Kibana', protocol: 'TCP', risk: 'High', vectors: 'Unauthenticated log exploration exposing secrets/PII', desc: 'Elastic visualization UI.', mitigation: 'Require SSO/RBAC authentication behind TLS reverse proxy.' },
  { port: 5672, service: 'RabbitMQ (AMQP)', protocol: 'TCP', risk: 'High', vectors: 'Default guest credentials, unencrypted queue tampering', desc: 'Message broker protocol.', mitigation: 'Remove default users, bind internally, prefer AMQPS (5671).' },
  { port: 5900, service: 'VNC', protocol: 'TCP', risk: 'High', vectors: 'Weak/empty VNC passwords, plaintext desktop streams', desc: 'Remote framebuffer graphical access.', mitigation: 'Tunnel over SSH or VPN; never expose directly.' },
  { port: 6379, service: 'Redis', protocol: 'TCP', risk: 'High', vectors: 'Unauthenticated RCE, SSH authorized_keys overwrite', desc: 'In-memory key-value data store.', mitigation: 'Bind to localhost/private network, enable ACLs/requirepass and TLS.' },
  { port: 6443, service: 'Kubernetes API', protocol: 'TCP', risk: 'High', vectors: 'Over-privileged kubeconfigs, anonymous RBAC rules', desc: 'Kubernetes control plane HTTPS API.', mitigation: 'Disable anonymous auth, restrict API server CIDR, enforce short-lived tokens.' },
  { port: 8080, service: 'HTTP-Alt / Proxy', protocol: 'TCP', risk: 'Medium', vectors: 'Exposed Tomcat/Jenkins/Actuator admin endpoints', desc: 'Alternative HTTP port for proxies and Java apps.', mitigation: 'Disable unused management endpoints; enforce reverse-proxy auth.' },
  { port: 8443, service: 'HTTPS-Alt', protocol: 'TCP', risk: 'Low', vectors: 'Outdated admin panel TLS configs or weak passwords', desc: 'Alternative HTTPS port for admin consoles.', mitigation: 'Restrict to management VPN and enforce MFA.' },
  { port: 9090, service: 'Prometheus / Cockpit', protocol: 'TCP', risk: 'Medium', vectors: 'Internal topology and metrics leakage', desc: 'Metrics scraping and system management UI.', mitigation: 'Protect behind reverse proxy auth; keep scraping internal.' },
  { port: 9200, service: 'Elasticsearch HTTP', protocol: 'TCP', risk: 'High', vectors: 'Mass unauthenticated index leaks and ransomware wiping', desc: 'Search and analytics REST API.', mitigation: 'Enable security/TLS, require RBAC tokens, never expose publicly.' },
  { port: 9418, service: 'Git Daemon', protocol: 'TCP', risk: 'Medium', vectors: 'Unencrypted repository reads, accidental write access', desc: 'Legacy unauthenticated git transport.', mitigation: 'Use HTTPS or SSH git endpoints instead.' },
  { port: 11211, service: 'Memcached', protocol: 'TCP/UDP', risk: 'High', vectors: 'Massive UDP amplification DDoS, unencrypted cache dump', desc: 'Distributed memory caching daemon.', mitigation: 'Disable UDP, bind to 127.0.0.1/private subnet, enable SASL.' },
  { port: 27017, service: 'MongoDB', protocol: 'TCP', risk: 'High', vectors: 'Unauthenticated database exfiltration & ransom wiping', desc: 'Document NoSQL database engine.', mitigation: 'Enable authorization, enforce TLS, restrict network binding.' },
  { port: 51820, service: 'WireGuard', protocol: 'UDP', risk: 'Low', vectors: 'Key leakage if private keys are mishandled', desc: 'Modern kernel-space VPN tunnel.', mitigation: 'Use unique pre-shared keys and rotate peer configs on offboarding.' },
];

export const PortExplorer: React.FC = () => {
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'All' | 'High' | 'Medium' | 'Low'>('All');
  const [protoFilter, setProtoFilter] = useState<'All' | 'TCP' | 'UDP' | 'TCP/UDP'>('All');

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return PORT_REGISTRY.filter((p) => {
      if (riskFilter !== 'All' && p.risk !== riskFilter) return false;
      if (protoFilter !== 'All' && p.protocol !== protoFilter) return false;
      if (!q) return true;
      return (
        String(p.port).includes(q) ||
        p.service.toLowerCase().includes(q) ||
        p.desc.toLowerCase().includes(q) ||
        p.vectors.toLowerCase().includes(q) ||
        p.mitigation.toLowerCase().includes(q)
      );
    });
  }, [search, riskFilter, protoFilter]);

  const csvExport = useMemo(() => {
    const header = 'Port,Service,Protocol,Risk,Description,Vectors,Hardening';
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = filtered.map((p) =>
      [p.port, esc(p.service), p.protocol, p.risk, esc(p.desc), esc(p.vectors), esc(p.mitigation)].join(',')
    );
    return [header, ...rows].join('\n');
  }, [filtered]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by port, service, CVE, or vector (e.g. 445, Redis, Docker, Kerberos)…"
            className="w-full rounded-md border border-hairline bg-surface-inset pl-9 pr-3.5 py-2.5 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none min-h-[42px]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SegmentedControl
            ariaLabel="Risk level filter"
            value={riskFilter}
            onChange={setRiskFilter}
            options={[
              { value: 'All', label: 'All Risks' },
              { value: 'High', label: 'High' },
              { value: 'Medium', label: 'Medium' },
              { value: 'Low', label: 'Low' },
            ]}
          />
          <SegmentedControl
            ariaLabel="Protocol filter"
            value={protoFilter}
            onChange={setProtoFilter}
            options={[
              { value: 'All', label: 'All' },
              { value: 'TCP', label: 'TCP' },
              { value: 'UDP', label: 'UDP' },
              { value: 'TCP/UDP', label: 'Both' },
            ]}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted font-mono pb-2 border-b border-hairline">
        <span>
          Showing {filtered.length} of {PORT_REGISTRY.length} documented ports
        </span>
        <div className="flex items-center gap-2">
          <DownloadButton filename="credentia-ports.csv" content={csvExport} mimeType="text/csv;charset=utf-8" label="Export CSV" />
          <DownloadButton filename="credentia-ports.json" jsonData={filtered} label="JSON" />
        </div>
      </div>

      {filtered.length > 0 ? (
        <div className="rounded-md border border-hairline divide-y divide-hairline overflow-hidden">
          {filtered.map((item) => (
            <div key={item.port} className="bg-surface-inset hover:bg-surface transition-colors p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-xs font-semibold text-accent-ink bg-surface-raised border border-hairline rounded px-2.5 py-1 tabular-nums min-w-[60px] text-center">
                    {item.port}
                  </span>
                  <span className="text-sm font-semibold text-ink">{item.service}</span>
                  <StatusBadge tone="neutral">{item.protocol}</StatusBadge>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={item.risk === 'High' ? 'danger' : item.risk === 'Medium' ? 'warn' : 'safe'}>
                    {item.risk} risk
                  </StatusBadge>
                  <CopyButton text={`Port ${item.port}/${item.protocol} (${item.service}): ${item.mitigation}`} label="Copy fix" />
                </div>
              </div>
              <p className="text-xs text-ink-3">{item.desc}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                <div className="rounded border border-hairline bg-surface px-3 py-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-danger block mb-0.5">
                    Attack Vectors
                  </span>
                  <span className="text-ink-2">{item.vectors}</span>
                </div>
                <div className="rounded border border-hairline bg-surface px-3 py-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-safe block mb-0.5">
                    Hardening Directive
                  </span>
                  <span className="text-ink-2">{item.mitigation}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<Search className="w-5 h-5" />}
          title={`No matching ports for "${search}"`}
          description="Clear filters or try searching by port number (e.g. 6379), protocol, or keyword like database or TLS."
          action={
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setRiskFilter('All');
                setProtoFilter('All');
              }}
              className="px-3.5 py-2 rounded-md border border-hairline bg-surface-raised text-xs font-medium text-ink hover:border-strong cursor-pointer"
            >
              Reset filters
            </button>
          }
        />
      )}
    </div>
  );
};
