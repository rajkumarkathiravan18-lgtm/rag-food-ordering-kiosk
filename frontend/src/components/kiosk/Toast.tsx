import { useLocation } from 'react-router-dom';
import { useKiosk } from '../../context/KioskContext';

export function Toast() {
  const { toast, hideToast } = useKiosk();
  const { pathname } = useLocation();
  const visible = !!toast && (toast.path === null || toast.path === pathname);
  return (
    <div className="toast" role="status" hidden={!visible}>
      <span>{visible ? toast.message : ''}</span>
      {visible && toast.action && (
        <button type="button" onClick={() => { toast.action?.onClick(); hideToast(); }}>{toast.action.label}</button>
      )}
    </div>
  );
}
