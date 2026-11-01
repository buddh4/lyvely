import { Component } from 'vue';
import { Lazy } from '@lyvely/legacy-common';

export type ComponentRegistration<Props = any> = Component<Props> | Lazy<Component<Props>>;
