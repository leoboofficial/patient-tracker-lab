export type SebWindowMode = 'kiosk' | 'fullscreen';

export interface SebConfigOptions {
  startURL: string;
  windowMode: SebWindowMode;
  quitPasswordHash?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function isRunningInSafeExamBrowser(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/\bSEB\b|SafeExamBrowser|SEB-CA2-Portal/i.test(ua)) {
    return true;
  }
  const win = window as unknown as { SafeExamBrowser?: unknown };
  if (win.SafeExamBrowser) {
    return true;
  }
  return false;
}

export function getDefaultStudentPortalUrl(): string {
  if (typeof window === 'undefined') return '#/student';
  return `${window.location.origin}${window.location.pathname}#/student`;
}

export function getDefaultHostedSebUrl(customConfigUrl?: string): string {
  const custom = (customConfigUrl || '').trim();
  if (custom) {
    if (/^sebs?:\/\//i.test(custom)) {
      return custom.replace(/^sebs:\/\//i, 'https://').replace(/^seb:\/\//i, 'http://');
    }
    return custom;
  }
  if (typeof window === 'undefined') return 'ca2-exam.seb';
  const dir = window.location.pathname.endsWith('/')
    ? window.location.pathname
    : `${window.location.pathname.replace(/\/[^/]*$/, '')}/`;
  return `${window.location.origin}${dir}ca2-exam.seb`;
}

export function buildSebDeepLink(httpOrHttpsUrl: string): string {
  const trimmed = httpOrHttpsUrl.trim();
  if (/^sebs?:\/\//i.test(trimmed)) return trimmed;
  if (/^https:\/\//i.test(trimmed)) return trimmed.replace(/^https:\/\//i, 'sebs://');
  if (/^http:\/\//i.test(trimmed)) return trimmed.replace(/^http:\/\//i, 'seb://');
  return `sebs://${trimmed.replace(/^\/+/, '')}`;
}

export function buildSebConfigPlistXml(options: SebConfigOptions): string {
  const startUrl = escapeXml(options.startURL.trim() || getDefaultStudentPortalUrl());
  const useKiosk = options.windowMode === 'kiosk';
  const cleanHash = (options.quitPasswordHash || '').trim().toUpperCase();

  const quitPasswordBlock = cleanHash
    ? `  <key>hashedQuitPassword</key>
  <string>${escapeXml(cleanHash)}</string>
  <key>hashedAdminPassword</key>
  <string>${escapeXml(cleanHash)}</string>
`
    : '';

  return `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>originatorVersion</key>
  <string>SEB_Win_3.7.0</string>
  <key>startURL</key>
  <string>${startUrl}</string>
  <key>sebConfigPurpose</key>
  <integer>0</integer>
  <key>sebMode</key>
  <integer>0</integer>
  <key>browserViewMode</key>
  <integer>1</integer>
  <key>mainBrowserWindowWidthMode</key>
  <integer>2</integer>
  <key>mainBrowserWindowHeightMode</key>
  <integer>2</integer>
  <key>browserWindowTitleSuffix</key>
  <string>Safe Exam Browser — BCB52005 CA2 Portal</string>
  <key>enableBrowserWindowToolbar</key>
  <false/>
  <key>hideBrowserWindowToolbar</key>
  <true/>
  <key>showMenuBar</key>
  <false/>
  <key>showTaskBar</key>
  <false/>
  <key>showReloadButton</key>
  <true/>
  <key>showTime</key>
  <true/>
  <key>allowBrowsingBackForward</key>
  <false/>
  <key>allowQuit</key>
  <true/>
  <key>quitURLConfirm</key>
  <true/>
${quitPasswordBlock}  <key>createNewDesktop</key>
  <${useKiosk ? 'true' : 'false'}/>
  <key>killExplorerShell</key>
  <false/>
  <key>allowSwitchToApplications</key>
  <false/>
  <key>allowFlashFullscreen</key>
  <false/>
  <key>enablePrivateClipboard</key>
  <true/>
  <key>allowPrint</key>
  <false/>
  <key>enablePrintScreen</key>
  <false/>
  <key>allowScreenSharing</key>
  <false/>
  <key>allowVirtualMachine</key>
  <false/>
  <key>browserWindowAllowReload</key>
  <true/>
  <key>newBrowserWindowByLinkPolicy</key>
  <integer>0</integer>
  <key>newBrowserWindowByScriptPolicy</key>
  <integer>0</integer>
  <key>allowDeveloperConsole</key>
  <false/>
  <key>allowSpellCheck</key>
  <false/>
  <key>allowDictionaryLookup</key>
  <false/>
  <key>browserUserAgentWinDesktopMode</key>
  <integer>0</integer>
  <key>browserUserAgentMac</key>
  <integer>0</integer>
  <key>sendBrowserExamKey</key>
  <true/>
  <key>URLFilterEnable</key>
  <false/>
</dict>
</plist>
`;
}

export function downloadSebConfigFile(xml: string, filename = 'ca2-exam.seb'): void {
  const blob = new Blob([xml], { type: 'application/seb' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
