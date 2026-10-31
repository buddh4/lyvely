import { Component } from 'vue';
import { Lazy } from '@lyvely-next/legacy-common';

export type ComponentRegistration<Props = any> = Component<Props> | Lazy<Component<Props>>;
