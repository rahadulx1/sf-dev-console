<script setup lang="ts">
import Button from 'primevue/button';
import Toast from 'primevue/toast';
import { useToast } from 'primevue/usetoast';

const toast = useToast();
const run = (message: any) => {
  message.action.run();
  toast.remove(message);
};
</script>

<template>
  <Toast position="bottom-right">
    <template #message="{ message }">
      <div class="min-w-0 flex-1">
        <p class="font-semibold">{{ message.summary }}</p>
        <p v-if="message.detail" class="mt-1 text-[0.8125rem] break-words">{{ message.detail }}</p>
        <Button v-if="(message as any).action" :label="(message as any).action.label" link class="!p-0 mt-1" @click="run(message)" />
      </div>
    </template>
  </Toast>
</template>
