export type ToolCategory = 'all' | 'web' | 'crypto' | 'threat' | 'privacy' | 'code';

export interface PasswordAnalysis {
  strength: 'Very Weak' | 'Weak' | 'Medium' | 'Strong' | 'Very Strong';
  score: number;
  entropyBits: number;
  crackTime: string;
  crackTimeDisplay: string;
  crackTimes: {
    onlineThrottled: string;
    offlineSlow: string;
    offlineFast: string;
  };
  hasLower: boolean;
  hasUpper: boolean;
  hasDigits: boolean;
  hasSymbols: boolean;
  length: number;
  feedback: {
    warning?: string;
    suggestions: string[];
  };
}

export interface PhishingAnalysis {
  riskLevel: 'Safe' | 'Low' | 'Medium' | 'High' | 'Critical';
  score: number;
  suspicious: boolean;
  reasons: string[];
  evidence: Array<{
    category: string;
    description: string;
    severity: 'info' | 'warning' | 'danger';
  }>;
  tips: string[];
  extractedUrls: Array<{
    raw: string;
    hostname: string;
    protocol: string;
    pathname: string;
    hasPunycode: boolean;
    isIpAddress: boolean;
    isIpv6: boolean;
  }>;
  extractedUrl?: {
    raw: string;
    hostname: string;
    protocol: string;
    pathname: string;
    hasPunycode: boolean;
    isIpAddress: boolean;
    isIpv6: boolean;
  };
}

export interface HeaderAnalysisItem {
  name: string;
  value: string | null;
  present: boolean;
  rating: 'pass' | 'warn' | 'fail';
  description: string;
  recommended: string;
}

export interface SecurityHeadersReport {
  score: number;
  grade: 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';
  statusCode?: number;
  targetUrl?: string;
  headers: HeaderAnalysisItem[];
  rawHeaders: Record<string, string>;
}

export interface DnsRecord {
  name: string;
  type: number;
  typeName: string;
  TTL: number;
  data: string;
}

export interface DnsAuditReport {
  domain: string;
  records: DnsRecord[];
  spfRecord?: string;
  dmarcRecord?: string;
  hasCaa: boolean;
  warnings: string[];
}

export interface SASTFinding {
  line: number;
  ruleId: string;
  title: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  cwe: string;
  evidence: string;
  explanation: string;
  remediation: string;
}
