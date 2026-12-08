; 覆盖 NSIS 安装向导的默认安装目录。
; productName 是中文「牛宝」，electron-builder 默认会装到 …\Programs\牛宝\，
; 中文路径对捆绑的 Python/venv/原生模块是已知风险源。这里在向导初始化前把
; 「上次安装位置」预置成英文目录，安装器就会把它当默认值（用户仍可改）。
; 只写 HKCU：本安装器是 per-user 安装，不需要管理员权限。
!macro preInit
  SetRegView 64
  WriteRegExpandStr HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation "$LOCALAPPDATA\Programs\PABuddy"
!macroend
