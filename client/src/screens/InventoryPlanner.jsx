import { useState } from 'react';
import LiveReorderPlanner from './LiveReorderPlanner';
import UploadPlanner from './UploadPlanner';

const TABS = [
  { id: 'live', label: 'Live Store Reorders', Screen: LiveReorderPlanner },
  { id: 'upload', label: 'Sales Sheet Planner', Screen: UploadPlanner }
];

export default function InventoryPlanner() {
  const [tab, setTab] = useState(TABS[0].id);
  const { Screen } = TABS.find(t => t.id === tab);

  return (
    <>
      <div style={{ display: 'flex', gap: 8, padding: '16px 16px 0', flexWrap: 'wrap' }}>
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <Screen />
    </>
  );
}
