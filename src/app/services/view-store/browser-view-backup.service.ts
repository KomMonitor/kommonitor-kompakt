import { Injectable } from '@angular/core';
import { LOCAL_VIEWS_STORAGE_KEY } from './view-store.service';

/** Reads only the persisted local views, independently of the active store adapter. */
@Injectable({ providedIn: 'root' })
export class BrowserViewBackup {
  download(): 'downloaded' | 'absent' {
    // Do not parse, migrate or serialize: damaged and future formats need a backup too.
    const raw = localStorage.getItem(LOCAL_VIEWS_STORAGE_KEY);
    if (raw === null) return 'absent';

    const url = URL.createObjectURL(new Blob([raw], { type: 'application/json;charset=utf-8' }));
    const link = document.createElement('a');
    try {
      link.href = url;
      link.download = 'kommonitor-browserstand.json';
      link.hidden = true;
      document.body.appendChild(link);
      link.click();
    } finally {
      link.remove();
      // Keep the URL alive until the browser has handled the download action.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return 'downloaded';
  }
}
