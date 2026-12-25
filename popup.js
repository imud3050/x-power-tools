'use strict';

async function refreshCounts() {
  try {
    const data = await chrome.storage.local.get(['xpt_archive', 'xpt_accounts']);
    document.getElementById('savedCount').textContent = String((data.xpt_archive || []).length);
    document.getElementById('accountCount').textContent = String((data.xpt_accounts || []).length);
  } catch {
    document.getElementById('status').textContent = 'تعذر قراءة بيانات الإضافة.';
  }
}

refreshCounts();
