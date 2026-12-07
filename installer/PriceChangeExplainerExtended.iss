; Inno Setup script: PriceChangeExplainerExtended-Setup-<version>.exe from dist\app (see release.yml).
; Per-user install (no admin rights). Data and settings live in %APPDATA%\PriceChangeExplainerExtended,
; outside the install folder, so updates keep them. Embedded SQLite database; no Docker, Node.js or server needed.
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif

[Setup]
AppId={{9C2D5B7E-3F41-4A8C-B6D2-7E1A0C5F9B34}
AppName=Price Change Explainer Extended
AppVersion={#AppVersion}
AppPublisher=Capstone project (Randicor Epic scenario)
DefaultDirName={localappdata}\Programs\PriceChangeExplainerExtended
DefaultGroupName=Price Change Explainer Extended
PrivilegesRequired=lowest
OutputDir=..\dist
OutputBaseFilename=PriceChangeExplainerExtended-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
ArchitecturesInstallIn64BitMode=x64compatible
ArchitecturesAllowed=x64compatible
WizardStyle=modern
UninstallDisplayName=Price Change Explainer Extended

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "..\dist\app\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{group}\Price Change Explainer Extended"; Filename: "{app}\node.exe"; Parameters: """{app}\launcher.mjs"""; WorkingDir: "{app}"
Name: "{group}\Uninstall Price Change Explainer Extended"; Filename: "{uninstallexe}"
Name: "{userdesktop}\Price Change Explainer Extended"; Filename: "{app}\node.exe"; Parameters: """{app}\launcher.mjs"""; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\node.exe"; Parameters: """{app}\launcher.mjs"""; WorkingDir: "{app}"; Description: "Start Price Change Explainer Extended now"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if CurUninstallStep = usPostUninstall then
  begin
    { default button is No: the database (submissions, audit trail) and settings are kept unless the user says Yes }
    if MsgBox('Also remove my data (database with all submissions and the audit trail, settings with the AI key, backups)?',
              mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
      DelTree(ExpandConstant('{userappdata}\PriceChangeExplainerExtended'), True, True, True);
  end;
end;
