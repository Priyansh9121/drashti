import { execFileSync } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { powershellEnv, powershellPath } from '../../system/powershell';

/**
 * .NET resolves native identities internally. Only the six integer policy facts per object can leave the child.
 * Windows PowerShell starts as the store starts it, without PSModulePath (wifi-windows-acl.ts).
 */
export function inspectNativeWifiAccess(directory: string, file: string): unknown {
  const root = process.env['SystemRoot'];
  if (!root || !isAbsolute(root)) throw new Error('Native private-access check unavailable.');
  const script = `
$ErrorActionPreference = 'Stop'
try {
  $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
  function Inspect($path) {
    $acl = Get-Acl -LiteralPath $path
    $rules = @($acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier]))
    $current = 0; $other = 0; $inherit = 0
    foreach ($rule in $rules) {
      if ($rule.IdentityReference -eq $user -and $rule.AccessControlType -eq 'Allow' -and
          $rule.FileSystemRights -eq [System.Security.AccessControl.FileSystemRights]::FullControl -and
          $rule.PropagationFlags -eq 'None') { $current++ } else { $other++ }
      if ($rule.InheritanceFlags -eq 'ContainerInherit,ObjectInherit') { $inherit++ }
    }
    return @{ owner = [int]($acl.GetOwner([System.Security.Principal.SecurityIdentifier]) -eq $user);
      protected = [int]$acl.AreAccessRulesProtected; rules = $rules.Count;
      currentFull = $current; otherRules = $other; inherit = $inherit }
  }
  @{ schema = 2; directory = (Inspect $env:DRASHTI_WIFI_ACL_DIR); file = (Inspect $env:DRASHTI_WIFI_ACL_FILE) } | ConvertTo-Json -Compress
} catch { exit 1 }
`;
  try {
    const raw = execFileSync(
      powershellPath(),
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      {
        windowsHide: true,
        encoding: 'utf8',
        stdio: 'pipe',
        timeout: 5000,
        maxBuffer: 4096,
        env: powershellEnv({ DRASHTI_WIFI_ACL_DIR: directory, DRASHTI_WIFI_ACL_FILE: file }),
      },
    );
    const parsed: unknown = JSON.parse(raw);
    // Reconstruct an allowlisted numeric record, never publish arbitrary child output or parse errors.
    if (!parsed || typeof parsed !== 'object') throw new Error();
    const object = parsed as Record<string, unknown>;
    const result: Record<string, unknown> = { schema: 2 };
    for (const key of ['directory', 'file']) {
      const value = object[key];
      if (!value || typeof value !== 'object') throw new Error();
      const facts: Record<string, number> = {};
      for (const name of ['owner', 'protected', 'rules', 'currentFull', 'otherRules', 'inherit']) {
        const fact = (value as Record<string, unknown>)[name];
        if (typeof fact !== 'number' || !Number.isSafeInteger(fact) || fact < 0 || fact > 64)
          throw new Error();
        facts[name] = fact;
      }
      result[key] = facts;
    }
    return result;
  } catch {
    throw new Error('Native private-access check failed.');
  }
}
