import * as vscode from 'vscode';

/**
 * Registers the official Figma MCP server for the team, so the Figma UI agents work without
 * editing mcp.json. Setting tokenGuard.figma.mcpServer: remote | desktop | off.
 * Uses the MCP provider API only when this VS Code version has it.
 */
const URLS: Record<string, string> = {
  remote: 'https://mcp.figma.com/mcp',
  desktop: 'http://127.0.0.1:3845/mcp',
};

export function registerFigmaMcp(): vscode.Disposable[] {
  const lm: any = vscode.lm as any;
  const Def: any = (vscode as any).McpHttpServerDefinition;
  if (typeof lm.registerMcpServerDefinitionProvider !== 'function' || typeof Def !== 'function') {
    return [];
  }
  const changed = new vscode.EventEmitter<void>();
  const provider = {
    onDidChangeMcpServerDefinitions: changed.event,
    provideMcpServerDefinitions: async () => {
      const mode = vscode.workspace.getConfiguration('tokenGuard.figma').get<string>('mcpServer') ?? 'remote';
      const url = URLS[mode];
      return url ? [new Def('figma', vscode.Uri.parse(url))] : [];
    },
  };
  return [
    changed,
    lm.registerMcpServerDefinitionProvider('tokenGuard.figma', provider),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('tokenGuard.figma')) {
        changed.fire();
      }
    }),
  ];
}
