interface ByokGuide {
  keysUrl: string;
  docsUrl: string;
  /** Steps for the AI surface. */
  setupSteps: string[];
  /** Steps for the media surface (audit A12: no "configure em IA e mídia"). */
  mediaSetupSteps: string[];
  costNote: string;
}

const note = 'A assinatura da Organicat não inclui o consumo da API. O provedor cobra na sua conta. Use o catálogo disponível na conexão e confira o preço antes de gerar.';
const guide = (keysUrl: string, docsUrl: string, category: string): ByokGuide => {
  const head = [
    'Abra o painel oficial pelo botão abaixo e selecione a conta ou projeto que fará o pagamento.',
    'Crie uma chave de API com as permissões necessárias. Uma assinatura de chat não substitui o acesso à API.',
    'Cole a chave neste formulário e teste a conexão. O teste da Organicat não inicia geração de conteúdo.',
    category,
  ];
  const tail =
    'Para trocar a chave, salve a nova aqui. Para encerrar o acesso, remova a conexão e revogue a chave também no painel oficial.';
  return {
    keysUrl, docsUrl, costNote: note,
    setupSteps: [
      ...head,
      'Salve e escolha os modelos por categoria em Configurações de IA. Prefira modelos de texto para copy, imagem para arte, vídeo para clipes e fala para narração, conforme a conexão.',
      tail,
    ],
    mediaSetupSteps: [
      ...head,
      'Salve e escolha este provedor nas categorias de mídia compatíveis (imagem, vídeo ou fala) ao gerar uma peça.',
      tail,
    ],
  };
};

export const BYOK_GUIDES: Record<string, ByokGuide> = {
  openai: guide('https://platform.openai.com/api-keys', 'https://developers.openai.com/api/docs/guides/api-keys',
    'Para copy e revisão, escolha um modelo de texto. Para arte, configure a categoria de imagem disponível na sua conexão OpenAI.'),
  anthropic: guide('https://platform.claude.com/keys/api-keys', 'https://platform.claude.com/docs/en/get-api-key',
    'Use os modelos Claude do catálogo para texto, revisão e análise de referências. Essa conexão não é uma ferramenta de geração de vídeo.'),
  google: guide('https://aistudio.google.com/apikey', 'https://aistudio.google.com/docs/api-key',
    'Use Gemini para texto e análise visual. Configure os demais formatos apenas quando estiverem disponíveis no catálogo da conta.'),
  openrouter: guide('https://openrouter.ai/settings/keys', 'https://openrouter.ai/docs/api_reference/authentication',
    'Escolha o modelo de texto pelo catálogo da conta. Compare capacidade, preço e privacidade antes de definir o padrão.'),
  fal: guide('https://fal.ai/dashboard/keys', 'https://fal.ai/docs/api-reference/platform-apis/authentication',
    'Escolha um modelo da categoria de imagem ou vídeo compatível com a peça.'),
  replicate: guide('https://replicate.com/account/api-tokens', 'https://replicate.com/docs/topics/security/api-tokens',
    'Confira entradas e duração do modelo antes de gerar uma imagem ou clipe.'),
  elevenlabs: guide('https://elevenlabs.io/app/settings/api-keys', 'https://elevenlabs.io/docs/api-reference/authentication',
    'Para narração, escolha uma voz autorizada e um modelo de fala disponível na conta.'),
};
