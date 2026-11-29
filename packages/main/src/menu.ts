import { Menu, BrowserWindow, app, shell, dialog } from 'electron'

/**
 * Commands the renderer owns. Its own key handler runs them (ahead of Monaco),
 * so a key press handled there never reaches these menu accelerators; the menu
 * items make the shortcuts discoverable and clickable.
 */
export const MENU_COMMANDS = [
  'openSettings',
  'closeTab',
  'nextTab',
  'previousTab',
  'toggleSidebar',
  'showConnections',
  'showHistory',
  'focusAI',
  'toggleResultsPane',
  'runQuery',
  'cancelQuery',
] as const

export type MenuCommand = (typeof MENU_COMMANDS)[number]

export function createApplicationMenu(
  mainWindow: BrowserWindow,
  checkForUpdates?: () => Promise<void>
) {
  const isMac = process.platform === 'darwin'
  // Reloading mid-session drops in-flight queries; keep it to development
  const isDev = !app.isPackaged

  const send = (command: MenuCommand) => mainWindow.webContents.send('menu:command', command)

  const settingsItem: Electron.MenuItemConstructorOptions = {
    label: 'Settings…',
    accelerator: 'CmdOrCtrl+,',
    click: () => send('openSettings'),
  }

  // Cmd/Ctrl+W closes a query tab; in the popped-out results window it closes that window
  const closeTabItem: Electron.MenuItemConstructorOptions = {
    label: 'Close Tab',
    accelerator: 'CmdOrCtrl+W',
    click: () => {
      const focused = BrowserWindow.getFocusedWindow()
      if (focused && focused !== mainWindow) focused.close()
      else send('closeTab')
    },
  }

  // Custom About handler
  const showAboutDialog = async () => {
    const response = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'About Shiny',
      message: `Shiny ${app.getVersion()}`,
      detail: 'An extensible SPARQL client built with Electron and Vue 3',
      buttons: ['GitHub Wiki', 'OK'],
      defaultId: 1,
      cancelId: 1,
    })

    // If "GitHub Wiki" button (index 0) was clicked
    if (response.response === 0) {
      await shell.openExternal('https://github.com/bdgould/shiny/wiki')
    }
  }

  // Only present in packaged builds, where updates are enabled.
  const updateItems: Electron.MenuItemConstructorOptions[] = checkForUpdates
    ? [{ label: 'Check for Updates…', click: () => void checkForUpdates() }]
    : []

  const template: Electron.MenuItemConstructorOptions[] = [
    // App menu (macOS only)
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              {
                label: 'About Shiny',
                click: showAboutDialog,
              },
              ...updateItems,
              { type: 'separator' as const },
              settingsItem,
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : []),

    // File menu
    {
      label: 'File',
      submenu: [
        {
          label: 'New Query',
          accelerator: 'CmdOrCtrl+N',
          click: () => {
            mainWindow.webContents.send('menu:newQuery')
          },
        },
        { type: 'separator' as const },
        {
          label: 'Open Query...',
          accelerator: 'CmdOrCtrl+O',
          click: () => {
            mainWindow.webContents.send('menu:openQuery')
          },
        },
        {
          label: 'Save Query...',
          accelerator: 'CmdOrCtrl+S',
          click: () => {
            mainWindow.webContents.send('menu:saveQuery')
          },
        },
        {
          label: 'Save Results...',
          accelerator: 'CmdOrCtrl+Shift+S',
          click: () => {
            // Both the main window and the popped-out results window handle
            // this; send it to whichever the user is looking at.
            const target = BrowserWindow.getFocusedWindow() ?? mainWindow
            target.webContents.send('menu:saveResults')
          },
        },
        { type: 'separator' as const },
        closeTabItem,
        ...(isMac
          ? [{ role: 'close' as const, label: 'Close Window', accelerator: 'CmdOrCtrl+Shift+W' }]
          : [
              { type: 'separator' as const },
              settingsItem,
              { type: 'separator' as const },
              { role: 'quit' as const },
            ]),
      ],
    },

    // Edit menu
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' as const },
        { role: 'redo' as const },
        { type: 'separator' as const },
        { role: 'cut' as const },
        { role: 'copy' as const },
        { role: 'paste' as const },
        ...(isMac
          ? [
              { role: 'pasteAndMatchStyle' as const },
              { role: 'delete' as const },
              { role: 'selectAll' as const },
              { type: 'separator' as const },
              {
                label: 'Speech',
                submenu: [{ role: 'startSpeaking' as const }, { role: 'stopSpeaking' as const }],
              },
            ]
          : [
              { role: 'delete' as const },
              { type: 'separator' as const },
              { role: 'selectAll' as const },
            ]),
      ],
    },

    // View menu
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Sidebar', accelerator: 'CmdOrCtrl+B', click: () => send('toggleSidebar') },
        {
          label: 'Connections',
          accelerator: 'CmdOrCtrl+Shift+C',
          click: () => send('showConnections'),
        },
        { label: 'History', accelerator: 'CmdOrCtrl+Shift+H', click: () => send('showHistory') },
        { label: 'AI Assistant', accelerator: 'CmdOrCtrl+I', click: () => send('focusAI') },
        { type: 'separator' as const },
        {
          label: 'Toggle Results Pane',
          accelerator: 'CmdOrCtrl+J',
          click: () => send('toggleResultsPane'),
        },
        {
          label: 'Toggle Results Window',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            mainWindow.webContents.send('menu:toggleResultsWindow')
          },
        },
        { type: 'separator' as const },
        { role: 'resetZoom' as const },
        { role: 'zoomIn' as const },
        { role: 'zoomOut' as const },
        { type: 'separator' as const },
        { role: 'togglefullscreen' as const },
        { type: 'separator' as const },
        // Force Reload is left out: its default Cmd/Ctrl+Shift+R belongs to the results window
        ...(isDev ? [{ role: 'reload' as const }] : []),
        { role: 'toggleDevTools' as const },
      ],
    },

    // Query menu
    {
      label: 'Query',
      submenu: [
        { label: 'Run Query', accelerator: 'CmdOrCtrl+Enter', click: () => send('runQuery') },
        { label: 'Cancel Query', accelerator: 'CmdOrCtrl+.', click: () => send('cancelQuery') },
        { type: 'separator' as const },
        {
          label: 'Format Query',
          accelerator: 'CmdOrCtrl+Shift+F',
          click: () => {
            mainWindow.webContents.send('menu:formatQuery')
          },
        },
      ],
    },

    // Window menu
    {
      label: 'Window',
      submenu: [
        { label: 'Show Next Tab', accelerator: 'Ctrl+Tab', click: () => send('nextTab') },
        {
          label: 'Show Previous Tab',
          accelerator: 'Ctrl+Shift+Tab',
          click: () => send('previousTab'),
        },
        { type: 'separator' as const },
        { role: 'minimize' as const },
        { role: 'zoom' as const },
        ...(isMac
          ? [
              { type: 'separator' as const },
              { role: 'front' as const },
              { type: 'separator' as const },
              { role: 'window' as const },
            ]
          : [{ role: 'close' as const, accelerator: 'Ctrl+Shift+W' }]),
      ],
    },

    // Help menu
    {
      role: 'help' as const,
      submenu: [
        {
          label: 'Learn More',
          click: async () => {
            await shell.openExternal('https://github.com/bdgould/shiny')
          },
        },
        ...(isMac
          ? []
          : [
              { type: 'separator' as const },
              ...updateItems,
              {
                label: 'About Shiny',
                click: showAboutDialog,
              },
            ]),
      ],
    },
  ]

  const menu = Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
}
