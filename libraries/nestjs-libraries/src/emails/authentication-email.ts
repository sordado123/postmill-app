import { ORGANICAT, PRODUCT_NAME } from '@postmill-ai/helpers/branding';
import { escapeHtml } from '@postmill-ai/nestjs-libraries/utils/escape.html';
type Kind = 'welcome' | 'activation' | 'verification' | 'reset' | 'invitation';
export function authenticationEmail(kind: Kind, url: string): [string, string] {
  const pt = ORGANICAT;
  const copy: Record<Kind, [string, string, string, string]> = {
    welcome: pt ? ['Boas-vindas à ' + PRODUCT_NAME, 'Sua conta está pronta. Configure sua organização, marque seus primeiros rascunhos e conecte IA somente se quiser.', 'Começar configuração', ''] : ['Welcome to ' + PRODUCT_NAME, 'Your account is ready. Set up your organization and start creating.', 'Start setup', ''],
    activation: pt ? ['Ative sua conta', 'Confirme seu cadastro para começar.', 'Ativar conta', 'Este link expira em sete dias. Se você não se cadastrou, ignore esta mensagem.'] : ['Activate your account', 'Confirm your registration to get started.', 'Activate account', 'This link expires in seven days. Ignore this message if you did not register.'],
    verification: pt ? ['Confirme seu endereço de e-mail', 'Confirme este endereço para sua conta na ' + PRODUCT_NAME + '.', 'Confirmar e-mail', 'Este link expira em 24 horas. Se você não solicitou, ignore esta mensagem.'] : ['Verify your email address', 'Confirm this address for your account.', 'Verify email address', 'This link expires in 24 hours. If you did not request it, ignore this email.'],
    reset: pt ? ['Redefina sua senha', 'Recebemos uma solicitação para alterar sua senha.', 'Redefinir senha', 'Este link expira em 20 minutos e só pode ser usado uma vez. Se você não solicitou, ignore esta mensagem.'] : ['Reset your password', 'A password reset was requested for your account.', 'Reset password', 'This link expires in 20 minutes and can only be used once. Ignore this message if you did not request it.'],
    invitation: pt ? ['Você recebeu um convite para uma organização', 'Você foi convidado para colaborar em uma organização.', 'Aceitar convite', 'Este link expira em uma hora.'] : ['You have been invited to join an organization', 'You have been invited to collaborate in an organization.', 'Accept invitation', 'This link expires in one hour.'],
  };
  const [subject, intro, action, footer] = copy[kind];
  return [subject, '<p>' + escapeHtml(intro) + '</p><p><a href="' + escapeHtml(url) + '">' + escapeHtml(action) + '</a></p><p>' + escapeHtml(footer) + '</p>'];
}
