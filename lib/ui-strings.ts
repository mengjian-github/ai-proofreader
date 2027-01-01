export type UiStrings = {
  menu: string;
  account: string;
  signIn: string;
  signOut: string;
  loading: string;
  checkout: string;
  manageBilling: string;
  paywallTitle: string;
  paywallExport: string;
  paywallLimit: string;
  paywallWait: string;
  paywallFree: string;
  paywallPaid: string;
  paywallDismiss: string;
  notNow: string;
  checkText: string;
  addText: string;
  runCheck: string;
  checking: string;
  sample: string;
  sampleCredit: string;
  sampleResultNote: string;
  pasteLabel: string;
  pasteHint: string;
  pastePlaceholder: string;
  chooseHint: string;
  textType: string;
  fileButton: string;
  checkOptions: string;
  spelling: string;
  mechanics: string;
  readability: string;
  countSuffix: string;
  countTitle: string;
  protectedTitle: string;
  protectedBody: string;
  reviewTitle: string;
  reviewHint: string;
  resultTitle: string;
  cleanText: string;
  showDiff: string;
  noAccepted: string;
  acceptedTitle: string;
  copyAccepted: string;
  copied: string;
  copyFailed: string;
  download: string;
  accept: string;
  reject: string;
  acceptAll: string;
  rejectAll: string;
  clear: string;
  clearLabel: string;
  textTooLong: string;
  checkedFirstWords: string;
  chooseFirst: string;
  fileReadError: string;
    fileTooLarge: string;
  checkError: string;
  spellingReason: string;
  repeatedReason: string;
  doubledReason: string;
  punctuationReason: string;
  grammarReason: string;
  sentenceReason: string;
  noSuggestions: string;
  acceptedCount: string;
  rejectedCount: string;
  pendingCount: string;
  statusReady: string;
  statusAccepted: string;
  statusRejected: string;
  cloudTitle: string;
  cloudTerms: string;
  cloudBulletDepth: string;
  cloudBulletChunks: string;
  cloudBulletControl: string;
  cloudNote: string;
  brandHome: string;
  footerPromise: string;
  mobileNavigation: string;
  contactName: string;
  contactEmail: string;
  contactMessage: string;
  contactSubmit: string;
  contactSending: string;
  contactStored: string;
  contactError: string;
  contactNameHint: string;
  contactEmailHint: string;
  contactMessageHint: string;
  moreOptions: string;
  changeOptions: string;
  cloudButton: string;
  words: string;
  found: string;
  all: string;
  cleanHint: string;
  changesHint: string;
  suggestion: string;
  workingDetail: string;
  comingSoon: string;
  errorEmpty: string;
  errorTooLong: string;
  protecting: string;
  resultReady: string;
  errorAnalysis: string;
  errorType: string;
  errorRead: string;
  errorCopy: string;
  downloaded: string;
  heading: string;
  intro: string;
  ruleOnly: string;
  suggestionsFound: string;
  reviewed: string;
  filtersLabel: string;
  filterAll: string;
  filterSpelling: string;
  filterMechanics: string;
  filterReadability: string;
  missingSpace: string;
  decisionLabel: string;
  noFilterResults: string;
  previewLabel: string;
  statusAcceptedView: string;
  originalView: string;
  previewHint: string;
  privacy: string;
  statusPending: string;
  errorInput: string;
  acceptAllDescription: string;
  startOver: string;
  tryAgain: string;
  removeFile: string;
  categoryRepetition: string;
  categoryMechanics: string;
  categoryClarity: string;
  repeatedWord: string;
  doubleSpace: string;
  spaceBeforePunctuation: string;
  longSentence: string;
  spellingCorrection: string;
  grammarPattern: string;
  punctuationLabel: string;
  sentences: string;
  longSentences: string;
  addToDictionary: string;
  addedToDictionary: string;
  dictionaryError: string;

  fileTypeError: string;
  fileLoaded: string;
  enterText: string;
  emptyError: string;
  textTooShort: string;
  progress: string;
  reviewResult: string;
  noIssues: string;
  fileError: string;
  copyError: string;
  sourceLabel: string;
  sourcePlaceholder: string;
  localNote: string;
  resultsTitle: string;
  reset: string;
  pending: string;
  allCategories: string;
  categorySpelling: string;
  categoryGrammar: string;
  categoryStyle: string;
  deletion: string;
  readabilityTitle: string;
};

export function uiStringsFor(_language: string): UiStrings {
  return {
    menu: "Menu",
    account: "Account",
    signIn: "Sign in with Google",
    signOut: "Sign out",
    loading: "Loading…",
    checkout: "Get Pro",
    manageBilling: "Manage billing",
    paywallTitle: "Want a deeper academic edit?",
    paywallExport: "Take your accepted changes into Word",
    paywallLimit: "This check reached the free allowance",
    paywallWait: "Your local check is still running",
    paywallFree: "Free",
    paywallPaid: "Pro",
    paywallDismiss: "Dismiss",
    notNow: "Not now",
    checkText: "Check your text",
    addText: "Add text to check",
    runCheck: "Proofread my text",
    checking: "Checking your text…",
    sample: "Try a sample",
    sampleCredit: "Sample paragraph written for this demo — clear it and paste your own text.",
    sampleResultNote: "Example result for the sample paragraph — paste your own text to check your own writing.",
    pasteLabel: "Paste your academic text",
    pasteHint: "Up to 8,000 words per check · .txt files supported",
    pastePlaceholder: "Paste a paragraph, essay or thesis section here…",
    chooseHint: "Choose a plain-text file (.txt), or paste your writing below.",
    textType: "TXT",
    fileButton: "Choose a .txt file",
    checkOptions: "Check options",
    spelling: "Spelling & word use",
    mechanics: "Punctuation & repeated words",
    readability: "Sentence readability",
    countSuffix: "to review",
    countTitle: "suggestions to review",
    protectedTitle: "Protected zones",
    protectedBody: "Bracket citations, URLs, inline numbers, capitalised terms and acronyms are protected before checking.",
    reviewTitle: "Review each change",
    reviewHint: "Accept or reject every suggestion. Only accepted changes enter the clean text.",
    resultTitle: "Your proofread text",
    cleanText: "Clean text",
    showDiff: "View changes",
    noAccepted: "No accepted changes yet. The original wording is preserved below.",
    acceptedTitle: "Clean text with your accepted changes",
    copyAccepted: "Copy text",
    copied: "Copied to clipboard",
    copyFailed: "Copy failed. Select the text and copy it manually.",
    download: "Download accepted text (.txt)",
    accept: "Accept",
    reject: "Reject",
    acceptAll: "Accept all",
    rejectAll: "Reject all",
    clear: "Start again",
    clearLabel: "Clear the current text and review",
    textTooLong: "This text is over 8,000 words. The check covers the first 8,000 words and notes what was skipped.",
    checkedFirstWords: "Checked the first $1 of $2 words. The rest was not checked; paste the remaining section to check it.",
    chooseFirst: "Paste or choose some text first.",
    fileReadError: "That file could not be read. Choose a UTF-8 plain-text .txt file.",
    fileTooLarge: "That file is over 1 MB. Choose a smaller plain-text file.",
    checkError: "The local check could not finish. Your text is still here; try again.",
    spellingReason: "Possible spelling or word-use error",
    repeatedReason: "Repeated word",
    doubledReason: "Double space",
    punctuationReason: "Space before punctuation",
    grammarReason: "Grammar or word form",
    sentenceReason: "Long sentence",
    noSuggestions: "No surface issues found. Your original text is ready to copy or download.",
    acceptedCount: "accepted",
    rejectedCount: "rejected",
    pendingCount: "pending",
    statusReady: "Ready",
    statusAccepted: "Accepted",
    statusRejected: "Rejected",
    cloudTitle: "Keep author control. Add a deeper edit only when you need it.",
    cloudTerms: "$1 for your first month, then $9.95/month",
    cloudBulletDepth: "Pro adds deeper cloud-assisted academic language review.",
    cloudBulletChunks: "40 cloud-edited chunks per month, up to 500 words each.",
    cloudBulletControl: "The same accept-or-reject review before anything is exported.",
    cloudNote: "The free local check remains free and never uploads your text.",
    brandHome: "AI Proofreader home",
    footerPromise: "Careful academic corrections, with every decision left to the author.",
    mobileNavigation: "Mobile navigation",
    contactName: "Name (optional)",
    contactEmail: "Email for our reply",
    contactMessage: "Message",
    contactSubmit: "Send message",
    contactSending: "Sending your message…",
    contactStored: "Your message was stored. We will reply to the email you provided.",
    contactError: "Your message could not be stored. Please check the fields and try again.",
    contactNameHint: "What should we call you?",
    contactEmailHint: "We use this only to reply to this message.",
    contactMessageHint: "Describe the result, question or request. Do not paste confidential research.",
    moreOptions: "More options",
    changeOptions: "Rules enabled. Recheck to apply changes.",
    cloudButton: "Get Pro — $1 first month",
    words: "words",
    found: "suggestions to review",
    all: "All suggestions",
    cleanHint: "Only changes you accepted are applied.",
    changesHint: "Review every suggestion before exporting.",
    suggestion: "Suggested correction",
    workingDetail: "Checking spelling, punctuation, grammar and sentence length on this device.",
    comingSoon: "Coming soon",
    errorEmpty: "Add some text to check.",
    errorTooLong: "Free checks are limited to 8,000 words. Shorten the text and try again.",
    protecting: "Checking on your device…",
    resultReady: "Suggestions ready",
    errorAnalysis: "The text could not be checked. Try again.",
    errorType: "Choose a plain-text .txt file.",
    errorRead: "The file could not be read. Try another text file.",
    errorCopy: "Copy failed. Select the text and copy it manually.",
    downloaded: "Clean text downloaded.",
    heading: "Proofread your writing",
    intro: "Paste up to 8,000 words or choose a TXT file.",
    ruleOnly: "Nothing changes until you accept a suggestion.",
    suggestionsFound: "Suggestions ready to review",
    reviewed: "suggestions reviewed",
    filtersLabel: "Filter suggestions",
    filterAll: "All",
    filterSpelling: "Spelling",
    filterMechanics: "Grammar & punctuation",
    filterReadability: "Clarity & style",
    missingSpace: "Possible missing space",
    decisionLabel: "Suggestion decision",
    noFilterResults: "No suggestions in this filter.",
    previewLabel: "Clean text preview",
    statusAcceptedView: "Accepted changes applied",
    originalView: "Original text",
    previewHint: "Only accepted changes are included.",
    privacy: "Your text stays in this browser tab.",

    statusPending: "pending",
    errorInput: "Enter at least one word before running the check.",
    acceptAllDescription: "Accept every spelling, repetition and spacing correction. Long sentences stay under your control.",
    startOver: "Start over",
    tryAgain: "Try again",
    removeFile: "Remove the chosen file",
    categoryRepetition: "Repeated word",
    categoryMechanics: "Grammar & punctuation",
    categoryClarity: "Clarity & style",
    repeatedWord: "Repeated word",
    doubleSpace: "Double space",
    spaceBeforePunctuation: "Space before punctuation",
    longSentence: "Long sentence",
    spellingCorrection: "Spelling",
    grammarPattern: "Grammar pattern",
    punctuationLabel: "Punctuation",
    sentences: "sentences",
    longSentences: "long sentences",
    addToDictionary: "Add to dictionary",
    addedToDictionary: "Added to your local dictionary. The check now leaves this word unchanged.",
    dictionaryError: "The word could not be saved in this browser. You can still accept or reject the suggestion.",
    fileTypeError: "Choose a UTF-8 plain-text .txt file.",
    fileLoaded: "File loaded. Review the text, then run the check.",
    enterText: "Paste some text",
    emptyError: "No lines: paste some text to check.",
    textTooShort: "This text is shorter than a few words, so there is nothing to check yet. Paste a sentence or more.",
    progress: "Checking your text",
    reviewResult: "Review your result",
    noIssues: "No surface issues found in this check.",
    fileError: "The file could not be read. Choose another UTF-8 text file.",
    copyError: "Copy failed. Select the text and copy it manually.",
    sourceLabel: "Text to proofread",
    sourcePlaceholder: "Paste or write your academic English here…",
    localNote: "Rule-based check. Your text stays in this browser.",
    resultsTitle: "Proofreading results",
    reset: "Start over",
    pending: "pending",
    allCategories: "All",
    categorySpelling: "Spelling",
    categoryGrammar: "Grammar & punctuation",
    categoryStyle: "Clarity & style",
    deletion: "Delete",
    readabilityTitle: "Readability",
  };
}
