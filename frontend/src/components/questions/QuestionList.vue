<template>
  <div
    class="surface p-4 sm:p-6 relative mb-6"
  >
    <QuestionActions
      v-if="isAdmin"
      :question="question"
      @deleted="emit('delete', $event)"
      @edit="emit('edit', $event)"
      class="absolute -top-1 right-0"
    />

    <div :class="split ? 'grid gap-6 lg:grid-cols-2 lg:items-start' : ''">
      <div>
        <div class="flex flex-wrap items-start mb-6 relative">
          <div
            v-if="questionNumber"
            class="flex items-center justify-center bg-indigo-600 text-white rounded-full w-8 h-8 mr-3 shrink-0 font-bold text-sm"
            style="box-shadow: 0 2px 4px rgba(59, 130, 246, 0.3)"
          >
            <span>{{ questionNumber }}</span>
          </div>
          <h2
            tabindex="-1"
            data-quiz-question-heading
            class="text-gray-800 font-medium text-lg sm:text-xl flex-1 leading-relaxed dark:text-white focus:outline-hidden"
            :class="split ? 'lg:text-[18px] lg:leading-8' : ''"
          >
            {{ question.question }}
          </h2>
        </div>

        <QuestionDescription
          v-if="split && routeName !== 'ExamView' && showDescription"
          :answered="answered"
          :description="question.description"
          class="mb-4 hidden lg:flex"
        />
      </div>

      <div>
        <div class="space-y-3 mb-4">
          <button type="button"
            v-for="(answer, idx) in answers"
            :key="idx"
            class="flex items-center w-full text-left p-3 sm:p-4 rounded-xl border transition-all duration-200 relative overflow-hidden"
            :class="buttonClass(answer, idx)"
            @click="onSelect(idx)"
            :aria-disabled="answered && !allowChange ? true : undefined"
            style="min-height: 3.5rem"
          >
            <div
              class="flex items-center justify-center rounded-full w-8 h-8 bg-white border mr-3 font-bold text-sm shrink-0 dark:bg-gray-700 dark:text-white"
            >
              {{ answerLetter(idx) }}
            </div>
            <div class="flex-1 text-sm sm:text-base dark:text-gray-200">
              {{ answer.answer }}
            </div>
            <div v-if="showCorrect" class="ml-2 shrink-0">
              <svg
                v-if="isCorrectAnswer(answer)"
                xmlns="http://www.w3.org/2000/svg"
                class="w-5 h-5 text-green-600"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fill-rule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  clip-rule="evenodd"
                />
              </svg>
              <svg
                v-else-if="isSelectedAnswer(idx)"
                xmlns="http://www.w3.org/2000/svg"
                class="w-5 h-5 text-red-600"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fill-rule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clip-rule="evenodd"
                />
              </svg>
            </div>
          </button>
        </div>
        <QuestionDescription
          v-if="!split && routeName !== 'ExamView' && showDescription"
          :answered="answered"
          :description="question.description"
          class="mt-2"
        />
      </div>
    </div>  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useRoute } from 'vue-router';
import { shuffleArray } from '@/utils/shuffleArray';
import QuestionActions from '@/components/questions/QuestionActions.vue';
import QuestionDescription from '@/components/questions/QuestionDescription.vue';
import { useStore } from 'vuex';

const store = useStore();
const currentUser = computed(() => store.getters['user/getUser']);
const isAdmin = computed(() => currentUser.value?.rola === 'admin');
// Props
const props = defineProps({
  question: { type: Object, required: true },
  answered: Boolean,
  selected: Number,
  showCorrect: Boolean,
  showDescription: { type: Boolean, default: true },
  selectedKey: String,
  questionNumber: { type: [String, Number], default: null },
  split: { type: Boolean, default: false },
  // Egzamin: po zaznaczeniu odpowiedzi można ją jeszcze zmienić.
  allowChange: { type: Boolean, default: false },
});

// Emits
const emit = defineEmits(['select', 'edit', 'delete']);

// Route
const route = useRoute();
const routeName = computed(() => route.name);

// Stan komponentu
const shuffledAnswers = ref([]);

// Obliczenia
const answers = computed(() => shuffledAnswers.value);

const selectedIndex = computed(() => {
  if (!props.selectedKey) return null;
  return answers.value.findIndex((a) => a.key === props.selectedKey);
});

// Obserwowanie zmian
watch(
  () => props.question,
  (newQuestion) => {
    shuffledAnswers.value = shuffleArray(
      ['answer_a', 'answer_b', 'answer_c', 'answer_d']
        .map((k) => newQuestion[k] && { ...newQuestion[k], key: k })
        .filter(Boolean)
    );
  },
  { immediate: true }
);

// Metody
function onSelect(index) {
  if (props.answered && !props.allowChange) return;
  emit('select', index, answers.value[index].key);
}

function buttonClass(answer, index) {
  const selected = selectedIndex.value === index;
  const canChange = !props.answered || props.allowChange;

  if (canChange) {
    if (props.answered && selected) {
      return 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-900/30 dark:border-amber-700 dark:text-amber-100 hover:border-amber-400 dark:hover:border-amber-500 shadow-xs';
    }
    return 'bg-white dark:bg-[var(--bg-bento)] border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 hover:border-indigo-300 hover:bg-indigo-50/60 dark:hover:border-indigo-700 dark:hover:bg-indigo-900/20 shadow-xs';
  }

  // Quiz po odpowiedzi: pokazujemy poprawną i błędną odpowiedź.
  if (props.showCorrect) {
    if (answer.isCorret || answer.isCorrect) {
      return 'bg-green-50 border-green-300 text-green-900 dark:bg-green-900/30 dark:border-green-700 dark:text-green-100';
    }
    if (selected) {
      return 'bg-red-50 border-red-300 text-red-900 dark:bg-red-900/30 dark:border-red-700 dark:text-red-100';
    }
    return 'bg-gray-50 border-gray-200 text-gray-500 cursor-default dark:bg-[var(--bg-bento)] dark:border-gray-800 dark:text-gray-400';
  }

  return selected
    ? 'bg-amber-50 border-amber-300 text-amber-900 dark:bg-amber-900/30 dark:border-amber-700 dark:text-amber-100'
    : 'bg-gray-50 border-gray-200 text-gray-500 cursor-default dark:bg-[var(--bg-bento)] dark:border-gray-800 dark:text-gray-400';
}

function answerLetter(idx) {
  return String.fromCharCode(65 + idx);
}

function isCorrectAnswer(answer) {
  return (answer.isCorrect || answer.isCorret) && props.showCorrect;
}

function isSelectedAnswer(index) {
  return selectedIndex.value === index && !isCorrectAnswer(answers.value[index]);
}

// Eksponuj odpowiedzi jako właściwość komponentu
defineExpose({
  answers: computed(() => shuffledAnswers.value),
});
</script>

<style scoped>
/* Minimal styles that couldn't be replaced with Tailwind */
@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* Apply animation to the root element */
div {
  animation: fadeIn 0.3s ease-out;
}
</style>
