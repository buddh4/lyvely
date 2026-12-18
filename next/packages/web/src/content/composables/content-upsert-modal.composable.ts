import { computed, ref, Ref } from 'vue';
import type { ContentModel, ContentTypeDefinition } from '@lyvely/core/shared';
import { v2 } from '../../core';
import type { IFormValidator } from '@lyvely/ui';
import type { z } from 'zod';
import { IEditOrCreateModalProps } from '../interfaces/edit-content-modal-props.interface';
import { useUpsertModel } from '@/common';
import { useWorkspaceStore } from '@/workspaces';
import { getContentFormModels, getContentTypeOptions } from '../registries';
import { StoreStatusPlugin } from '@/core';
import { useContentStore } from '../stores';
import { createI18nValidator } from '@/i18n';

/** The procedures of `contentCrud` that the modal calls. */
interface ContentProcedures {
  create(input: {
    wid: string;
    parentId?: string;
    data: object;
    tagNames?: string[];
  }): Promise<ContentModel>;
  update(input: {
    wid: string;
    cid: string;
    data: object;
    tagNames?: string[];
  }): Promise<ContentModel>;
}

export const ContentEditModalEmits = ['update:modelValue', 'success', 'cancel'];
type TContentEditModalEmits = 'update:modelValue' | 'success';

/**
 * Creates or edits content of a registered type through its module's `create` and `update` procedures. The form is
 * a plain object, validated against the schemas of the type's definition.
 */
export function useContentUpsertModal<TDefinition extends ContentTypeDefinition>(
  props: IEditOrCreateModalProps<any>,
  emit: (emit: TContentEditModalEmits, val?: any) => void
) {
  type TForm = z.input<TDefinition['create']> & { tagNames: string[] };

  const { content, initOptions, modelValue, type } = props;
  const contentStore = useContentStore();
  const options = getContentTypeOptions(type);
  const formModels = getContentFormModels(type);
  const schema = content ? options?.definition.update : options?.definition.create;

  if (!options || !formModels || !schema) {
    throw new Error(`Content type ${type} is missing a form definition`);
  }

  const showModal = computed({
    get: () => modelValue,
    set: (val: boolean) => {
      emit('update:modelValue', val);
      if (!val) updateStore.reset();
    },
  });

  const wid = useWorkspaceStore().workspace!.id;
  const client = v2().module(options.moduleId) as unknown as ContentProcedures;

  const updateStore = useUpsertModel<ContentModel, TForm, TForm>({
    // The update schema covers the whole form.
    partialUpdate: false,
    persistId: type,
    validator: createI18nValidator<TForm>(schema, {} as TForm),
    client: {
      create: ({ tagNames, ...data }) =>
        client.create({ wid, parentId: initOptions?.parentId, data, tagNames }),
      update: (cid, { tagNames, ...data }) => client.update({ wid, cid, data, tagNames }),
    },
    onSubmitSuccess: (response) => {
      // Tagging may have created tags.
      void useWorkspaceStore().reloadTags();
      if (isCreate.value) {
        contentStore.handleCreateContent(response);
      } else {
        contentStore.handleUpdateContent(response);
      }

      // This needs to be called before we hide the modal, otherwise dependent stores may be reset or handlers are rejected
      emit('success', response);

      showModal.value = false;
    },
  });

  if (content) {
    const tagNames = useWorkspaceStore().tagIdsToNames(content.tagIds);
    updateStore.setUpdateModel(content.id, { ...formModels.editModel(content), tagNames });
  } else {
    updateStore.setCreateModel({
      ...formModels.createModel(initOptions),
      tagNames: initOptions?.tagNames ?? [],
    });
  }

  const {
    model,
    validator,
    status,
    isCreate,
  }: {
    model: Ref<TForm>;
    validator: IFormValidator<TForm>;
    status: StoreStatusPlugin;
    isCreate: Ref<boolean>;
  } = updateStore;
  const { submit, reset } = updateStore;

  return {
    showModal,
    model,
    isCreate,
    validator,
    status: ref(status),
    submit,
    reset,
  };
}
