import { defineStore } from 'pinia';
import { ref } from 'vue';
import { z } from 'zod';
import type { WorkspaceRole } from '@lyvely/core/shared';
import { createI18nValidator } from '../../i18n';
import { loadingStatus, useStatus, v2 } from '../../core';
import { useWorkspaceStore } from './workspace.store';
import { useFlashStore } from '../../ui';
import { useMyWorkspacesStore } from './my-workspaces.store';
import type { Workspace } from '../workspace.types';

const UpdateWorkspaceForm = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500),
  visibility: z.string(),
});

/** Name, description and visibility of the active workspace, and archiving it. */
export const useUpdateWorkspaceStore = defineStore('update-workspace', () => {
  const workspaceStore = useWorkspaceStore();
  const status = useStatus();
  const model = ref({ name: '', description: '', visibility: 'member' as WorkspaceRole });
  const validator = ref(
    createI18nValidator(UpdateWorkspaceForm, model.value, {
      labelKey: 'workspaces.settings.general',
    })
  );

  function setModel({ name, description, visibility }: Workspace) {
    model.value = { name, description: description ?? '', visibility };
    validator.value.setModel(model.value);
    status.resetStatus();
  }

  function applyChanges(workspace: Workspace) {
    workspaceStore.updateWorkspace(workspace);
    useMyWorkspacesStore().put(workspace);
  }

  async function submit() {
    const wid = workspaceStore.workspace?.id;
    if (!wid || !(await validator.value.validate())) return;
    const { name, description, visibility } = model.value;
    const workspace = await loadingStatus(
      v2().core.workspaces.update({ wid, name, description: description || null, visibility }),
      status,
      validator.value
    );
    applyChanges(workspace);
    useFlashStore().addSavedFlash();
  }

  async function setArchived(archived: boolean) {
    const wid = workspaceStore.workspace?.id;
    if (!wid) return;
    try {
      applyChanges(
        await (archived
          ? v2().core.workspaces.archive({ wid })
          : v2().core.workspaces.restore({ wid }))
      );
    } catch (e) {
      useFlashStore().addUnknownErrorFlash();
    }
  }

  return {
    model,
    validator,
    status,
    setModel,
    submit,
    archive: () => setArchived(true),
    restore: () => setArchived(false),
  };
});
