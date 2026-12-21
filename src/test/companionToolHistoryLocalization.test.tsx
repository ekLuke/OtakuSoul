// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { LOCALES } from '../i18n/registry';
import { useAppStore } from '../store/useAppStore';
import { ToolWorkbenchTab } from '../components/companion/tabs/ToolWorkbenchTab';
import { italian } from './locales';

it('localizes app-generated tool history without translating clipboard content', () => {
  const prior = useAppStore.getState();
  const priorLocale = LOCALES.it;
  const coded = (code: string, params = {}) => JSON.stringify({ code, params });
  const denied = coded('backend.companion.toolNotApproved');
  LOCALES.it = italian;
  useAppStore.setState({
    appLanguage: 'it',
    detectDesktopWindow: vi.fn().mockResolvedValue(''),
    companionState: {
      hormones: { dopamine: 0, cortisol: 0, oxytocin: 0, fatigue: 0, mood_label: '', energy_level: 0 },
      emotion: { current: '', last_updated: 0, ema_scores: {}, history: [] },
      pending_tool_calls: [],
      tool_history: [
        { call_id: '0', tool_name: 'read_clipboard', success: true, output: denied, executed_at: 0 },
        { call_id: '1', tool_name: 'take_screenshot', success: false, output: denied, executed_at: 0 },
        { call_id: '2', tool_name: 'get_system_info', success: true, output: coded('backend.companion.systemInfo', { os: 'Windows', version: '11', kernel: 'test', host: 'local', hours: 2, minutes: 1, seconds: 7260, cpu: 'Test CPU', cores: 4, used: '2 GB', total: '8 GB', free: '6 GB', disks: '—' }), executed_at: 0 },
      ],
      settings: { auto_approve_safe_tools: true, countdown_seconds: 25, enable_neurohormones: true },
      active_window_title: '',
      is_afk: false,
      overlay_active: false,
    },
  });
  const rendered = render(<ToolWorkbenchTab />);
  try {
    expect(screen.getAllByText('Riuscita')).toHaveLength(2);
    expect(screen.getByText('Non riuscita')).toBeInTheDocument();
    expect(screen.getByText(/Azione non eseguita: hai rifiutato la richiesta/)).toBeInTheDocument();
    expect(screen.getByText(/Sistema operativo: Windows 11/)).toBeInTheDocument();
    expect(screen.getByText(denied)).toBeInTheDocument();
  } finally {
    rendered.unmount();
    useAppStore.setState(prior, true);
    LOCALES.it = priorLocale;
  }
});
