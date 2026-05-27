import { createApplication } from "@specific-dev/framework";
import { jwt, bearer } from "better-auth/plugins";
import * as appSchema from './db/schema/schema.js';
import * as authSchema from './db/schema/auth-schema.js';
import { registerScriptRoutes } from './routes/scripts.js';

const schema = { ...appSchema, ...authSchema };

// Create application with schema for full database type support
export const app = await createApplication(schema);

// Export App type for use in route files
export type App = typeof app;

// Enable authentication with email/password and JWT/Bearer plugins
app.withAuth({
  plugins: [
    jwt(),
    bearer(),
  ],
});

// Seed demo data idempotently
await seedDemoData();

// Register routes
registerScriptRoutes(app);

await app.run();
app.logger.info('Application running');

async function seedDemoData() {
  try {
    const demoUserExists = await app.db.query.user.findFirst({
      where: (users, { eq }) => eq(users.email, 'demo@promptflow.app'),
    });

    if (demoUserExists) {
      app.logger.info('Demo user already exists, skipping seed');
      return;
    }

    // Create demo user
    const demoUser = await app.auth.api.signUpEmail({
      body: {
        email: 'demo@promptflow.app',
        password: 'demo123456',
        name: 'Demo User',
      },
    });

    const userId = demoUser.user.id;
    app.logger.info({ userId }, 'Demo user created');

    // Seed sample scripts
    const sampleScripts = [
      {
        title: 'YouTube Channel Intro',
        language: 'en',
        content:
          "Hey everyone, welcome back to the channel! If you're new here, my name is Alex and this is where we talk about productivity, technology, and building a life you actually love.\n\nEvery week I drop new videos covering everything from the latest apps and tools to mindset shifts that can completely transform how you work and live. Whether you're a student, a professional, or just someone trying to get more out of your day — you're in the right place.\n\nToday's video is going to be a good one. We're diving deep into a topic that I get asked about constantly, and I think by the end of this you're going to walk away with some seriously actionable insights.\n\nSo if you haven't already, make sure you hit that subscribe button and ring the notification bell so you never miss an upload. Alright, let's get into it!",
        settings: {
          fontSize: 48,
          scrollSpeed: 1.2,
          textColor: '#FFFFFF',
          backgroundColor: '#1a1a2e',
        },
      },
      {
        title: 'Pitch de Produto - App de Finanças',
        language: 'pt',
        content:
          'Olá a todos! Hoje quero apresentar para vocês uma solução que vai transformar completamente a forma como você gerencia o seu dinheiro. Chama-se FinançasFácil, e foi criado pensando em pessoas como você — que trabalham duro, mas ainda assim sentem que o dinheiro some no fim do mês.\n\nCom o FinançasFácil, você consegue visualizar todas as suas despesas em tempo real, categorizar seus gastos automaticamente com inteligência artificial, e receber alertas personalizados antes de ultrapassar o seu orçamento. Tudo isso em um aplicativo simples, bonito e intuitivo.\n\nNos primeiros três meses de uso, nossos usuários relatam uma economia média de 23% nas despesas mensais. Isso não é mágica — é tecnologia a serviço da sua vida financeira.\n\nExperimente gratuitamente por 30 dias. Sem cartão de crédito, sem compromisso. Baixe agora e comece a transformar a sua relação com o dinheiro ainda hoje!',
        settings: {
          fontSize: 46,
          scrollSpeed: 1.0,
          textColor: '#FFFFFF',
          backgroundColor: '#0d1b2a',
        },
      },
      {
        title: 'Segmento de Noticias - Tecnología',
        language: 'es',
        content:
          'Buenas noches. Les habla María González con las noticias de tecnología de esta semana.\n\nEn el mundo de la inteligencia artificial, investigadores de varias universidades han anunciado un avance significativo en el procesamiento del lenguaje natural. El nuevo modelo, desarrollado en colaboración con laboratorios de tres continentes, promete reducir a la mitad el tiempo necesario para traducir documentos médicos complejos, lo que podría salvar miles de vidas en zonas de emergencia donde la barrera del idioma representa un obstáculo crítico.\n\nPor otro lado, la industria de los semiconductores continúa su proceso de recuperación tras los desafíos de la cadena de suministro de los últimos años. Según el informe publicado esta mañana, la producción global de chips ha alcanzado niveles récord, con un incremento del 34% respecto al mismo período del año anterior.\n\nSeguiremos informando sobre estos y otros temas a lo largo de la noche. Permanezcan con nosotros.',
        settings: {
          fontSize: 44,
          scrollSpeed: 0.9,
          textColor: '#F0F0F0',
          backgroundColor: '#111111',
        },
      },
    ];

    for (const script of sampleScripts) {
      const [created] = await app.db.insert(appSchema.scripts).values({
        userId,
        title: script.title,
        content: script.content,
        language: script.language,
        settings: script.settings,
      }).returning();
      app.logger.debug({ scriptId: created.id }, 'Script seeded');
    }

    app.logger.info({ count: sampleScripts.length }, 'Sample scripts seeded');
  } catch (error) {
    app.logger.error({ err: error }, 'Error seeding demo data');
  }
}
