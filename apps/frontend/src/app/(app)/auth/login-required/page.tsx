import { getT } from '@postmill-ai/react/translation/get.translation.service.backend';

export default async function LoginRequiredPage() {
  const t = await getT();
  return (
    <div className="fixed left-0 top-0 w-full h-full bg-[#f3f5f3] z-100 flex justify-center items-center p-[24px]">
      <div className="rounded-[16px] border border-[#e3e8e3] bg-white px-[32px] py-[28px] text-center text-[20px] font-[600] text-[#17201a] shadow-[0_1px_2px_rgba(23,32,26,.05),0_8px_24px_rgba(23,32,26,.05)]">
        {t(
          'login_to_use_the_wizard_to_generate_api_code',
          'Login to use the wizard to generate API code',
        )}
      </div>
    </div>
  );
}
