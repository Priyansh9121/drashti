import { execFile } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import { powershellEnv, powershellPath } from '../../system/powershell';

const runFile = promisify(execFile);
/** Replace the DACL in one native operation; do not reset through an inherited, temporarily broader ACL. */
export const PROTECT_WIFI_WINDOWS = `
$ErrorActionPreference = 'Stop'
try {
  $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
  $path = $env:DRASHTI_WIFI_ACL_PATH
  $item = Get-Item -LiteralPath $path -Force
  if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { exit 1 }
  if ($item.PSIsContainer) {
    $acl = New-Object System.Security.AccessControl.DirectorySecurity
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
  } else {
    $acl = New-Object System.Security.AccessControl.FileSecurity
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($identity, 'FullControl', 'Allow')
  }
  $acl.SetOwner($identity)
  $acl.SetAccessRuleProtection($true, $false)
  $acl.AddAccessRule($rule)
  Set-Acl -LiteralPath $path -AclObject $acl
  $actual = Get-Acl -LiteralPath $path
  $rules = @($actual.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]))
  if (-not $actual.AreAccessRulesProtected -or $actual.GetOwner([System.Security.Principal.SecurityIdentifier]) -ne $identity -or $rules.Count -ne 1) { exit 1 }
  $installed = $rules[0]
  if ($installed.IdentityReference -ne $identity -or $installed.AccessControlType -ne 'Allow' -or
      $installed.FileSystemRights -ne [System.Security.AccessControl.FileSystemRights]::FullControl -or
      $installed.PropagationFlags -ne 'None' -or $installed.InheritanceFlags -ne $rule.InheritanceFlags) { exit 1 }
} catch { exit 1 }
`;

/**
 * Absolute OS tool, no shell/profile, bounded output. Private subprocess error details never escape the store.
 * Without PSModulePath (system/powershell.ts): a Drashti started from PowerShell 7 hands 7's module folders to
 * its children, and Windows PowerShell then loads 7's Get-Acl and Set-Acl, fails, and no network saves (gate3).
 */
export async function protectWifiWindows(path: string): Promise<void> {
  const root = process.env['SystemRoot'];
  if (!root || !isAbsolute(root)) throw new Error('Private permissions unavailable.');
  await runFile(
    powershellPath(),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', PROTECT_WIFI_WINDOWS],
    {
      windowsHide: true,
      // As long as everything else Drashti starts PowerShell for (system/powershell.ts's 10 s): a busy PC can take
      // seconds to start it (D26). One that still runs out fails closed, and nothing new is kept.
      timeout: 10_000,
      maxBuffer: 8192,
      env: powershellEnv({ DRASHTI_WIFI_ACL_PATH: path }),
    },
  );
}
