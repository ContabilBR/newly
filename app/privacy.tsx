import React from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  Linking,
  useColorScheme,
  StyleSheet,
} from 'react-native';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { LIGHT_COLORS, DARK_COLORS } from '@/constants/Colors';

type Section = { heading: string; paragraphs: string[] };

const POLICY_BODY: Record<'pt' | 'en' | 'es', Section[]> = {
  pt: [
    {
      heading: 'Introdução',
      paragraphs: [
        'O PromptFlow é um aplicativo de teleprompter que permite gravar vídeos localmente no seu dispositivo. Esta Política de Privacidade explica quais informações coletamos, como as usamos e quais são seus direitos.',
        'Ao usar o PromptFlow, você concorda com as práticas descritas neste documento. Se tiver dúvidas, entre em contato conosco pelo e-mail indicado ao final.',
      ],
    },
    {
      heading: 'Informações que coletamos',
      paragraphs: [
        'Conta: quando você cria uma conta, coletamos seu e-mail e nome. Se você optar por entrar com Apple ou Google, recebemos um identificador único e, opcionalmente, o nome e e-mail fornecidos por esses serviços.',
        'Conteúdo gerado por você: roteiros e tomadas de vídeo são armazenados exclusivamente no seu dispositivo, usando o armazenamento local do aplicativo. Esses dados não são enviados para nenhum servidor.',
        'Permissões de dispositivo: solicitamos acesso à câmera e ao microfone para gravar vídeos. O acesso à biblioteca de fotos é solicitado apenas quando você decide salvar uma tomada na galeria. Essas permissões são usadas somente para as funções de gravação.',
      ],
    },
    {
      heading: 'Como usamos suas informações',
      paragraphs: [
        'Usamos seu e-mail e nome exclusivamente para autenticar sua conta e permitir que você acesse o aplicativo em diferentes dispositivos.',
        'Seus roteiros e vídeos ficam no dispositivo e são usados apenas para exibir e organizar seu conteúdo dentro do app.',
        'Não usamos suas informações para publicidade, rastreamento ou qualquer finalidade além das descritas aqui.',
      ],
    },
    {
      heading: 'Armazenamento e segurança',
      paragraphs: [
        'Roteiros e vídeos gravados ficam armazenados localmente no seu dispositivo (AsyncStorage e diretório de documentos do app). Eles não são enviados para a nuvem.',
        'Os dados da sua conta são gerenciados por um backend seguro. Toda comunicação entre o aplicativo e o servidor utiliza HTTPS.',
        'Adotamos medidas técnicas razoáveis para proteger suas informações, mas nenhum sistema é 100% seguro. Recomendamos manter seu dispositivo atualizado e protegido.',
      ],
    },
    {
      heading: 'Compartilhamento de informações',
      paragraphs: [
        'Não vendemos, alugamos nem compartilhamos seus dados pessoais com terceiros para fins comerciais.',
        'O PromptFlow não utiliza SDKs de analytics, publicidade ou rastreamento de terceiros.',
        'Você pode compartilhar seus próprios vídeos manualmente usando as funções de compartilhamento do sistema operacional. Esse compartilhamento é feito por você, a seu critério.',
      ],
    },
    {
      heading: 'Seus direitos',
      paragraphs: [
        'Você tem o direito de acessar, corrigir ou excluir os dados pessoais que temos sobre você.',
        'Usuários no Brasil têm direitos garantidos pela Lei Geral de Proteção de Dados (LGPD). Usuários na União Europeia têm direitos garantidos pelo GDPR. Usuários na Califórnia têm direitos garantidos pelo CCPA.',
        'Para exercer qualquer um desses direitos, entre em contato conosco pelo e-mail indicado na seção de Contato.',
      ],
    },
    {
      heading: 'Exclusão da conta',
      paragraphs: [
        'Você pode excluir sua conta a qualquer momento diretamente nas Configurações do aplicativo. Ao confirmar a exclusão, os dados da sua conta são removidos do nosso servidor.',
        'Roteiros e vídeos gravados ficam armazenados localmente no dispositivo e não são apagados automaticamente. Para removê-los, você pode desinstalar o aplicativo ou excluí-los pelo gerenciador de arquivos do dispositivo.',
      ],
    },
    {
      heading: 'Crianças',
      paragraphs: [
        'O PromptFlow não é destinado a crianças menores de 13 anos. Não coletamos intencionalmente informações de menores de 13 anos. Se você acredita que uma criança nos forneceu dados pessoais, entre em contato para que possamos removê-los.',
      ],
    },
    {
      heading: 'Alterações nesta política',
      paragraphs: [
        'Podemos atualizar esta Política de Privacidade periodicamente. Quando isso ocorrer, a data de "Última atualização" no topo desta página será revisada.',
        'Recomendamos que você revise esta política de tempos em tempos para se manter informado sobre como protegemos suas informações.',
      ],
    },
    {
      heading: 'Contato',
      paragraphs: [
        'Se você tiver dúvidas, solicitações ou preocupações sobre esta Política de Privacidade, entre em contato conosco:',
      ],
    },
  ],
  en: [
    {
      heading: 'Introduction',
      paragraphs: [
        'PromptFlow is a teleprompter app that lets you record videos locally on your device. This Privacy Policy explains what information we collect, how we use it, and what your rights are.',
        'By using PromptFlow, you agree to the practices described in this document. If you have any questions, please contact us at the email address listed at the end.',
      ],
    },
    {
      heading: 'Information we collect',
      paragraphs: [
        'Account: when you create an account, we collect your email address and name. If you sign in with Apple or Google, we receive a unique identifier and, optionally, the name and email provided by those services.',
        'User-generated content: scripts and video takes are stored exclusively on your device using the app\'s local storage. This data is never sent to any server.',
        'Device permissions: we request access to your camera and microphone to record videos. Access to your photo library is requested only when you choose to save a take to your gallery. These permissions are used solely for recording features.',
      ],
    },
    {
      heading: 'How we use your information',
      paragraphs: [
        'We use your email and name solely to authenticate your account and allow you to access the app across devices.',
        'Your scripts and videos stay on your device and are used only to display and organize your content within the app.',
        'We do not use your information for advertising, tracking, or any purpose beyond what is described here.',
      ],
    },
    {
      heading: 'Storage and security',
      paragraphs: [
        'Recorded scripts and videos are stored locally on your device (AsyncStorage and the app\'s document directory). They are not uploaded to the cloud.',
        'Your account data is managed by a secure backend. All communication between the app and the server uses HTTPS.',
        'We take reasonable technical measures to protect your information, but no system is 100% secure. We recommend keeping your device updated and protected.',
      ],
    },
    {
      heading: 'Sharing of information',
      paragraphs: [
        'We do not sell, rent, or share your personal data with third parties for commercial purposes.',
        'PromptFlow does not use any third-party analytics, advertising, or tracking SDKs.',
        'You may share your own videos manually using your operating system\'s share features. That sharing is done by you, at your discretion.',
      ],
    },
    {
      heading: 'Your rights',
      paragraphs: [
        'You have the right to access, correct, or delete the personal data we hold about you.',
        'Users in Brazil have rights guaranteed by the Lei Geral de Proteção de Dados (LGPD). Users in the European Union have rights guaranteed by the GDPR. Users in California have rights guaranteed by the CCPA.',
        'To exercise any of these rights, please contact us at the email address in the Contact section.',
      ],
    },
    {
      heading: 'Account deletion',
      paragraphs: [
        'You can delete your account at any time directly from the app\'s Settings screen. Once confirmed, your account data is removed from our server.',
        'Scripts and recorded videos are stored locally on your device and are not automatically deleted. To remove them, you can uninstall the app or delete them through your device\'s file manager.',
      ],
    },
    {
      heading: 'Children',
      paragraphs: [
        'PromptFlow is not directed to children under the age of 13. We do not knowingly collect personal information from children under 13. If you believe a child has provided us with personal data, please contact us so we can remove it.',
      ],
    },
    {
      heading: 'Changes to this policy',
      paragraphs: [
        'We may update this Privacy Policy from time to time. When we do, the "Last updated" date at the top of this page will be revised.',
        'We encourage you to review this policy periodically to stay informed about how we protect your information.',
      ],
    },
    {
      heading: 'Contact',
      paragraphs: [
        'If you have questions, requests, or concerns about this Privacy Policy, please reach out to us:',
      ],
    },
  ],
  es: [
    {
      heading: 'Introducción',
      paragraphs: [
        'PromptFlow es una aplicación de teleprompter que te permite grabar videos localmente en tu dispositivo. Esta Política de Privacidad explica qué información recopilamos, cómo la usamos y cuáles son tus derechos.',
        'Al usar PromptFlow, aceptas las prácticas descritas en este documento. Si tienes alguna pregunta, contáctanos en el correo electrónico indicado al final.',
      ],
    },
    {
      heading: 'Información que recopilamos',
      paragraphs: [
        'Cuenta: cuando creas una cuenta, recopilamos tu correo electrónico y nombre. Si inicias sesión con Apple o Google, recibimos un identificador único y, opcionalmente, el nombre y correo electrónico proporcionados por esos servicios.',
        'Contenido generado por el usuario: los guiones y tomas de video se almacenan exclusivamente en tu dispositivo, usando el almacenamiento local de la aplicación. Estos datos nunca se envían a ningún servidor.',
        'Permisos del dispositivo: solicitamos acceso a la cámara y al micrófono para grabar videos. El acceso a la biblioteca de fotos se solicita únicamente cuando decides guardar una toma en tu galería. Estos permisos se usan solo para las funciones de grabación.',
      ],
    },
    {
      heading: 'Cómo usamos su información',
      paragraphs: [
        'Usamos tu correo electrónico y nombre exclusivamente para autenticar tu cuenta y permitirte acceder a la aplicación en distintos dispositivos.',
        'Tus guiones y videos permanecen en el dispositivo y se usan únicamente para mostrar y organizar tu contenido dentro de la app.',
        'No usamos tu información para publicidad, rastreo ni ningún propósito más allá de los descritos aquí.',
      ],
    },
    {
      heading: 'Almacenamiento y seguridad',
      paragraphs: [
        'Los guiones y videos grabados se almacenan localmente en tu dispositivo (AsyncStorage y el directorio de documentos de la app). No se suben a la nube.',
        'Los datos de tu cuenta son gestionados por un backend seguro. Toda la comunicación entre la aplicación y el servidor utiliza HTTPS.',
        'Adoptamos medidas técnicas razonables para proteger tu información, pero ningún sistema es 100% seguro. Recomendamos mantener tu dispositivo actualizado y protegido.',
      ],
    },
    {
      heading: 'Compartir información',
      paragraphs: [
        'No vendemos, alquilamos ni compartimos tus datos personales con terceros con fines comerciales.',
        'PromptFlow no utiliza SDKs de análisis, publicidad ni rastreo de terceros.',
        'Puedes compartir tus propios videos manualmente usando las funciones de compartir del sistema operativo. Ese uso compartido lo realizas tú, a tu criterio.',
      ],
    },
    {
      heading: 'Sus derechos',
      paragraphs: [
        'Tienes derecho a acceder, corregir o eliminar los datos personales que tenemos sobre ti.',
        'Los usuarios en Brasil tienen derechos garantizados por la Lei Geral de Proteção de Dados (LGPD). Los usuarios en la Unión Europea tienen derechos garantizados por el GDPR. Los usuarios en California tienen derechos garantizados por la CCPA.',
        'Para ejercer cualquiera de estos derechos, contáctanos en el correo electrónico de la sección de Contacto.',
      ],
    },
    {
      heading: 'Eliminación de cuenta',
      paragraphs: [
        'Puedes eliminar tu cuenta en cualquier momento directamente desde la pantalla de Configuración de la app. Una vez confirmada la eliminación, los datos de tu cuenta se eliminan de nuestro servidor.',
        'Los guiones y videos grabados se almacenan localmente en tu dispositivo y no se eliminan automáticamente. Para borrarlos, puedes desinstalar la app o eliminarlos desde el administrador de archivos de tu dispositivo.',
      ],
    },
    {
      heading: 'Niños',
      paragraphs: [
        'PromptFlow no está dirigido a niños menores de 13 años. No recopilamos intencionalmente información personal de menores de 13 años. Si crees que un niño nos ha proporcionado datos personales, contáctanos para que podamos eliminarlos.',
      ],
    },
    {
      heading: 'Cambios en esta política',
      paragraphs: [
        'Podemos actualizar esta Política de Privacidad periódicamente. Cuando lo hagamos, se revisará la fecha de "Última actualización" en la parte superior de esta página.',
        'Te recomendamos revisar esta política de vez en cuando para mantenerte informado sobre cómo protegemos tu información.',
      ],
    },
    {
      heading: 'Contacto',
      paragraphs: [
        'Si tienes preguntas, solicitudes o inquietudes sobre esta Política de Privacidad, contáctanos:',
      ],
    },
  ],
};

const CONTACT_EMAIL = 'evertonvasconcelos@contabilbr.com';

const EFFECTIVE_DATE: Record<'pt' | 'en' | 'es', string> = {
  pt: 'Última atualização: 15/12/2024',
  en: 'Last updated: December 15, 2024',
  es: 'Última actualización: 15/12/2024',
};

export default function PrivacyScreen() {
  const { t, i18n } = useTranslation();
  const colorScheme = useColorScheme();
  const C = colorScheme === 'dark' ? DARK_COLORS : LIGHT_COLORS;

  const lang = (i18n.language?.slice(0, 2) as 'pt' | 'en' | 'es') || 'en';
  const sections = POLICY_BODY[lang] ?? POLICY_BODY.en;
  const effectiveDate = EFFECTIVE_DATE[lang] ?? EFFECTIVE_DATE.en;

  const handleEmailPress = () => {
    console.log('[Privacy] Contact email pressed');
    Linking.openURL(`mailto:${CONTACT_EMAIL}`);
  };

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: C.background,
    },
    scroll: {
      flex: 1,
    },
    content: {
      padding: 20,
      paddingBottom: 48,
    },
    appName: {
      fontSize: 22,
      fontWeight: '700',
      color: C.primary,
      marginBottom: 4,
    },
    effectiveDate: {
      fontSize: 13,
      color: C.textTertiary,
      marginBottom: 28,
    },
    section: {
      marginBottom: 24,
    },
    heading: {
      fontSize: 17,
      fontWeight: '700',
      color: C.text,
      marginBottom: 10,
    },
    paragraph: {
      fontSize: 15,
      lineHeight: 23,
      color: C.textSecondary,
      marginBottom: 10,
    },
    emailLink: {
      fontSize: 15,
      lineHeight: 23,
      color: C.primary,
      fontWeight: '600',
    },
  });

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: t('privacyPolicy'),
          headerShown: true,
        }}
      />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.appName}>PromptFlow</Text>
        <Text style={styles.effectiveDate}>{effectiveDate}</Text>

        {sections.map((section, sIdx) => {
          const isLastSection = sIdx === sections.length - 1;
          return (
            <View key={sIdx} style={styles.section}>
              <Text style={styles.heading}>{section.heading}</Text>
              {section.paragraphs.map((para, pIdx) => (
                <Text key={pIdx} style={styles.paragraph}>
                  {para}
                </Text>
              ))}
              {isLastSection && (
                <Pressable onPress={handleEmailPress}>
                  <Text style={styles.emailLink}>{CONTACT_EMAIL}</Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}
