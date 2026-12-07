async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: options.body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () => request('/health'),
  getTemplates: () => request('/api/templates'),
  listProjects: () => request('/api/projects'),
  getProject: (id) => request(`/api/projects/${encodeURIComponent(id)}`),
  createProject: (payload) =>
    request('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  saveProject: (id, payload) =>
    request(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  duplicateProject: (id) =>
    request(`/api/projects/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST'
    }),
  deleteProject: (id) =>
    request(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),
  generateStoryboard: (id, payload) =>
    request(`/api/projects/${encodeURIComponent(id)}/generate-storyboard`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  generateProductVideo: (id, payload) =>
    request(`/api/projects/${encodeURIComponent(id)}/generate-product-video`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  generateFromPrompt: (id, payload) =>
    request(`/api/projects/${encodeURIComponent(id)}/generate-from-prompt`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  logRender: (id, payload) =>
    request(`/api/projects/${encodeURIComponent(id)}/renders`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  listAssets: () => request('/api/assets'),
  uploadAsset: (file) => {
    const form = new FormData();
    form.append('file', file);
    return request('/api/assets', {
      method: 'POST',
      body: form
    });
  },
  deleteAsset: (filename) =>
    request(`/api/assets/${encodeURIComponent(filename)}`, {
      method: 'DELETE'
    })
};
