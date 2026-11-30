# Lossless public source-object inventories

2026-11-30 23:23:30 AEDT. Two exported UI3 manifests formerly mapped source file paths directly to Git blob IDs. The generic-api-key rule interpreted seven filenames per file as credential names. Every14value was independently verified as the committed source file's GitBLOB.

The public copy now represents each source-path value as an object with gitObjectType=blob and oid, on separate JSON lines. Replacing those objects with their oid reproduces the original JSON EXACTLY; no source/spec/unit/count/assertion/evidence has been removed. Original private manifests are untouched. Scanner config and guards are unchanged. Bad metadata commits were unpublished; backed up outside Git refs and rebuilt from the current remote tip without force.
