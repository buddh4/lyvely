<script setup lang="ts">
import { resolveComponentRegistration } from '../../helpers';
import { getComponentStackEntries } from './interfaces';
import { computed, ComputedRef, unref } from 'vue';
import { isNil } from '@lyvely-next/common';

interface IProps {
  id: string;
  props?: Record<string, unknown>;
  context?: any;
}

const props = defineProps<IProps>();

const componentDefinitions = computed<
  {
    id: string;
    modelValue?: boolean;
    component: any;
    props: any;
    on?: Record<string, (...args: any[]) => void>;
    condition: ComputedRef<boolean>;
  }[]
>(() => {
  const definitions = getComponentStackEntries(props.id);
  const result = [];
  for (const definition of definitions.value) {
    result.push({
      id: definition.id,
      modelValue: !!definition.props?.modelValue,
      component: resolveComponentRegistration(definition.component),
      props: { ...definition.props, ...props.props },
      on: definition.on || {},
      condition: computed(() => {
        const condition =
          typeof definition.condition === 'function'
            ? definition.condition(props.context)
            : definition.condition;
        if (isNil(condition)) return true;
        return unref(condition);
      }),
    });
  }
  return result;
});
</script>

<template>
  <div>
    <template v-for="definition in componentDefinitions" :key="definition.id">
      <Component
        :is="definition.component"
        v-if="definition.condition.value"
        v-bind="definition.props"
        v-on="definition.on"
        @update:model-value="
          (value: any) => {
            definition.props.modelValue = value;
          }
        " />
    </template>
  </div>
</template>

<style scoped></style>
