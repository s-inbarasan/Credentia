export interface LogAlert {
  lineNumber: number;
  ip: string;
  severity: 'critical' | 'high' | 'medium';
  category: string;
  sample: string;
}

export interface LogSummary {
  totalLines: number;
  parsedLines: number;
  format: 'combined' | 'jsonl' | 'syslog' | 'mixed';
  statusCounts: Record<string, number>;
  topIps: Array<{ ip: string; count: number; errorCount: number }>;
  topPaths: Array<{ path: string; count: number }>;
  alerts: LogAlert[];
  bruteForceIps: Array<{ ip: string; failedCount: number }>;
}

const COMBINED_REGEX =
  /^(\S+)\s+\S+\s+\S+\s+\[([^\]]+)\]\s+"([A-Z]+)\s+(\S+)\s+HTTP\/[\d.]+"\s+(\d{3})\s+(\S+)(?:\s+"([^"]*)"\s+"([^"]*)")?/;

const ATTACK_SIGNATURES: Array<{ category: string; severity: LogAlert['severity']; regex: RegExp }> = [
  {
    category: 'Log4Shell / JNDI Probe',
    severity: 'critical',
    regex: /\$\{(?:jndi|lower|upper|env):/i,
  },
  {
    category: 'SQL Injection Probe',
    severity: 'high',
    regex: /(?:union\s+(?:all\s+)?select|'\s*or\s+['"]?1['"]?\s*=\s*['"]?1|information_schema|sleep\(\d+\)|benchmark\(|;\s*drop\s+table)/i,
  },
  {
    category: 'Path Traversal / LFI',
    severity: 'high',
    regex: /(?:\.\.\/|\.\.\\|%2e%2e%2f|%2e%2e\/|\/etc\/passwd|\/proc\/self\/environ|win\.ini)/i,
  },
  {
    category: 'XSS Probe',
    severity: 'medium',
    regex: /(?:<script\b|%3cscript|javascript:|onerror\s*=|onload\s*=|document\.cookie)/i,
  },
  {
    category: 'Sensitive File Enumeration',
    severity: 'medium',
    regex: /(?:\/\.env\b|\/\.git\/|\/wp-config\.php|\/phpinfo\.php|\/backup\.sql|\/id_rsa\b|\/\.aws\/credentials)/i,
  },
  {
    category: 'SSRF Metadata Probe',
    severity: 'critical',
    regex: /(?:169\.254\.169\.254|metadata\.google\.internal|100\.100\.100\.200)/i,
  },
  {
    category: 'Command Injection Probe',
    severity: 'critical',
    regex: /(?:;\s*(?:cat|wget|curl|nc|bash|sh|id|whoami)\b|\|\s*(?:sh|bash|nc)\b|`[^`]*(?:id|whoami|curl)[^`]*`)/i,
  },
  {
    category: 'Scanner User-Agent',
    severity: 'medium',
    regex: /(?:sqlmap|nikto|nmap|masscan|acunetix|nuclei|dirbuster|gobuster|wpscan)/i,
  },
];

export function analyzeSecurityLogs(rawText: string): LogSummary {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const statusCounts: Record<string, number> = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  const ipStats = new Map<string, { count: number; errorCount: number }>();
  const pathStats = new Map<string, number>();
  const alerts: LogAlert[] = [];

  let parsedLines = 0;
  let combinedCount = 0;
  let jsonCount = 0;
  let syslogCount = 0;

  lines.forEach((line, idx) => {
    let ip = 'unknown';
    let path = '';
    let status = 0;
    let inspectTarget = line;

    try {
      if (line.startsWith('{') && line.endsWith('}')) {
        const obj = JSON.parse(line) as Record<string, unknown>;
        jsonCount += 1;
        parsedLines += 1;
        ip = String(obj.ip || obj.client_ip || obj.remote_addr || obj.host || 'unknown');
        path = String(obj.path || obj.url || obj.uri || '');
        status = Number(obj.status || obj.status_code || 0);
        inspectTarget = `${path} ${String(obj.user_agent || obj.ua || '')} ${String(obj.message || '')}`;
      } else {
        const cm = line.match(COMBINED_REGEX);
        if (cm) {
          combinedCount += 1;
          parsedLines += 1;
          ip = cm[1];
          path = cm[4];
          status = Number(cm[5]);
          inspectTarget = `${path} ${cm[7] || ''} ${cm[8] || ''}`;
        } else {
          // Syslog fallback (SSH failed password, auth alerts, etc.)
          const ipMatch = line.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/);
          if (ipMatch) ip = ipMatch[0];
          if (/^[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}|^\d{4}-\d{2}-\d{2}T/.test(line)) {
            syslogCount += 1;
            parsedLines += 1;
          }
          if (/failed password|authentication failure|invalid user|accepted publickey/i.test(line)) {
            const stat = ipStats.get(ip) || { count: 0, errorCount: 0 };
            stat.count += 1;
            if (/failed|invalid/i.test(line)) stat.errorCount += 1;
            ipStats.set(ip, stat);
          }
        }
      }
    } catch {
      // Fallback to raw signature check
    }

    if (status >= 200 && status < 300) statusCounts['2xx'] += 1;
    else if (status >= 300 && status < 400) statusCounts['3xx'] += 1;
    else if (status >= 400 && status < 500) statusCounts['4xx'] += 1;
    else if (status >= 500 && status < 600) statusCounts['5xx'] += 1;

    if (combinedCount > 0 || jsonCount > 0) {
      if (ip !== 'unknown') {
        const stat = ipStats.get(ip) || { count: 0, errorCount: 0 };
        stat.count += 1;
        if (status >= 400 && status < 500) {
          stat.errorCount += 1;
        }
        ipStats.set(ip, stat);
      }
      if (path) {
        pathStats.set(path, (pathStats.get(path) || 0) + 1);
      }
    }

    let decodedInspect = inspectTarget;
    try {
      decodedInspect = decodeURIComponent(inspectTarget.replace(/\+/g, ' '));
    } catch {
      // leave raw
    }

    for (const sig of ATTACK_SIGNATURES) {
      if (sig.regex.test(inspectTarget) || sig.regex.test(decodedInspect)) {
        alerts.push({
          lineNumber: idx + 1,
          ip,
          severity: sig.severity,
          category: sig.category,
          sample: (path || line).slice(0, 140),
        });
      }
    }
  });

  const formats = [combinedCount > 0, jsonCount > 0, syslogCount > 0].filter(Boolean).length;
  const format: LogSummary['format'] =
    formats > 1 ? 'mixed' : jsonCount > 0 ? 'jsonl' : syslogCount > 0 ? 'syslog' : 'combined';

  const topIps = Array.from(ipStats.entries())
    .map(([ip, v]) => ({ ip, count: v.count, errorCount: v.errorCount }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const topPaths = Array.from(pathStats.entries())
    .map(([path, count]) => ({ path, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const bruteForceIps = Array.from(ipStats.entries())
    .filter(([ip, v]) => ip !== 'unknown' && v.errorCount >= 4)
    .map(([ip, v]) => ({ ip, failedCount: v.errorCount }))
    .sort((a, b) => b.failedCount - a.failedCount);

  return {
    totalLines: lines.length,
    parsedLines,
    format,
    statusCounts,
    topIps,
    topPaths,
    alerts: alerts.slice(0, 200),
    bruteForceIps,
  };
}
