<script setup lang="ts">
import EnvBadge from '@/components/EnvBadge.vue';
import { ArrowRight, Cloud } from '@lucide/vue';
import Button from 'primevue/button';
import Select from 'primevue/select';
import { computed } from 'vue';
import AppCallout from '@/components/AppCallout.vue';
import EmptyState from '@/components/EmptyState.vue';
import { orgIdOf, type Org } from '@/lib/types';
import { isConnected } from './orgs';

const props = defineProps<{ orgs: Org[] }>();
defineEmits<{ next: [] }>();
const source = defineModel<string>('source', { required: true });
const target = defineModel<string>('target', { required: true });

const find = (id: string) => props.orgs.find((org) => orgIdOf(org) === id);
const sides = computed(() =>
  [
    { key: 'source', title: 'Source org', label: 'Source (read only)', text: 'Metadata is retrieved from this org for browsing and comparison. Nothing here is changed.', value: source.value, other: target.value },
    { key: 'target', title: 'Target org', label: 'Target (would change on deployment)', text: 'Selected metadata is compared against this org, and only deployed here after your explicit confirmation.', value: target.value, other: source.value },
  ].map((side) => {
    const org = find(side.value);
    const options = [...props.orgs]
      .sort((a, b) => orgIdOf(a).localeCompare(orgIdOf(b)))
      .map((item) => {
        const id = orgIdOf(item);
        const taken = id === side.other && side.other !== side.value;
        return {
          id,
          sandbox: !!item.isSandbox,
          description: `${item.isSandbox ? 'Sandbox' : 'Production'} · ${item.username}${taken ? ' · already selected' : isConnected(item) ? '' : ' · reauthorization required'}`,
          disabled: taken || !isConnected(item),
        };
      });
    const groups = [
      { label: 'Production orgs', items: options.filter((option) => !option.sandbox) },
      { label: 'Sandbox orgs', items: options.filter((option) => option.sandbox) },
    ].filter((group) => group.items.length);
    return { ...side, org, groups, ready: !!org && isConnected(org) };
  }),
);
const same = computed(() => !!source.value && source.value === target.value);
const canContinue = computed(() => sides.value.every((side) => side.ready) && !same.value);

function choose(key: string, value: string) {
  if (key === 'source') source.value = value;
  else target.value = value;
}
</script>

<template>
  <EmptyState v-if="!orgs.length" :icon="Cloud" title="No authorized orgs found" text="Authorize an org from the Overview page first." />
  <template v-else>
    <section class="card flex flex-col gap-4 p-5">
      <div class="grid items-start gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <template v-for="(side, index) in sides" :key="side.key">
          <ArrowRight v-if="index" :size="20" class="mt-8 hidden text-muted md:block" aria-hidden="true" />
          <div class="field">
            <span class="field-label">{{ side.label }}</span>
            <Select
              :model-value="side.value"
              :options="side.groups"
              option-group-label="label"
              option-group-children="items"
              option-label="id"
              option-value="id"
              option-disabled="disabled"
              placeholder="Select an org…"
              aria-label="Choose an authorized org"
              @update:model-value="(value: string) => choose(side.key, value)"
            >
              <template #option="{ option }">
                <span><b class="block">{{ option.id }}</b><small class="hint">{{ option.description }}</small></span>
              </template>
            </Select>
            <p v-if="side.org" class="hint flex items-center gap-2"><EnvBadge :sandbox="!!side.org.isSandbox" /> {{ side.org.username }}</p>
            <p v-else class="hint">{{ side.text }}</p>
          </div>
        </template>
      </div>
    </section>

    <AppCallout v-if="same" tone="danger" :icon="Cloud" title="Source and target must be different orgs">
      A deployment between the same org twice would have no effect. Choose two different authorized orgs.
    </AppCallout>
    <template v-for="side in sides" :key="side.key">
      <AppCallout v-if="side.value && !side.ready" tone="danger" :icon="Cloud" :title="`${side.title} ${side.value} is not connected`">
        {{ side.org?.connectedStatus || 'This saved org is no longer available in Salesforce CLI.' }} Choose another org or reauthorize it first.
      </AppCallout>
    </template>

    <div>
      <Button :disabled="!canContinue" @click="$emit('next')">Continue to metadata <ArrowRight :size="16" aria-hidden="true" /></Button>
    </div>
  </template>
</template>
